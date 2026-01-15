package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"sync"
	"time"
)

// TokenManager handles fetching and refreshing the CRDB OAuth2 token.
type TokenManager struct {
	clientID     string
	clientSecret string
	scope        string
	tokenURL     string
	basicAuth    string

	mu        sync.Mutex
	token     string
	expiresAt time.Time
}

// Invalidate clears the cached token (for use after 401 Unauthorized)
func (tm *TokenManager) Invalidate() {
	tm.mu.Lock()
	defer tm.mu.Unlock()
	tm.token = ""
	tm.expiresAt = time.Time{}
}

func NewTokenManager() *TokenManager {
	tm := &TokenManager{
		clientID:     os.Getenv("CRDB_CLIENT_ID"),
		clientSecret: os.Getenv("CRDB_CLIENT_SECRET"),
		scope:        os.Getenv("CRDB_SCOPE"),
		tokenURL:     os.Getenv("CRDB_TOKEN_URL"),
		basicAuth:    os.Getenv("CRDB_BASIC_AUTH"),
	}

	// Pre-fetch token to avoid cold start delay on first request
	go func() {
		_, _ = tm.GetToken()
	}()

	return tm
}

func (tm *TokenManager) GetToken() (string, error) {
	tm.mu.Lock()
	defer tm.mu.Unlock()

	if tm.token != "" && time.Now().Before(tm.expiresAt.Add(-5*time.Minute)) {
		return tm.token, nil
	}

	token, expiresIn, err := tm.fetchToken()
	if err != nil {
		return "", err
	}
	tm.token = token
	tm.expiresAt = time.Now().Add(time.Duration(expiresIn) * time.Second)
	return tm.token, nil
}

func (tm *TokenManager) fetchToken() (string, int, error) {
	data := []byte("grant_type=client_credentials&scope=" + tm.scope)
	req, err := http.NewRequest("POST", tm.tokenURL, bytes.NewBuffer(data))
	if err != nil {
		return "", 0, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	if tm.basicAuth != "" {
		req.Header.Set("Authorization", "Basic "+tm.basicAuth)
	}

	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", 0, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		body, _ := io.ReadAll(resp.Body)
		return "", 0, errors.New("token fetch failed: " + string(body))
	}

	var result struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", 0, err
	}
	if result.AccessToken == "" {
		return "", 0, errors.New("no access_token in response")
	}
	return result.AccessToken, result.ExpiresIn, nil
}
