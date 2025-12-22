
package handlers

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
	"strings"
	"github.com/golang-jwt/jwt/v5"

	"github.com/google/uuid"
)

// Global TokenManager instance
var tokenManager = NewTokenManager()

/* =========================================================
   TYPES & HANDLER
========================================================= */

type MandatesHandler struct {
	DB *sql.DB

	liquidationPending map[int]time.Time
	liquidationMu      sync.Mutex
}

/* =========================================================
   HELPERS
========================================================= */

func convertDDMMYYYYToISO(d string) string {
	t, err := time.Parse("02/01/2006", d)
	if err != nil {
		return d
	}
	return t.Format("2006-01-02")
}

/* =========================================================
   LIST MANDATES
========================================================= */

type Mandate struct {
	ID                int       `json:"id"`
	CustomerID        int       `json:"customer_id"`
	TotalAmount       float64   `json:"total_amount"`
	InstallmentAmount float64   `json:"installment_amount"`
	StartDate         string    `json:"start_date"`
	EndDate           string    `json:"end_date"`
	Frequency         int       `json:"frequency"`
	FrequencyType     string    `json:"frequency_type"`
	Status            string    `json:"status"`
	CreatedAt         time.Time `json:"created_at"`
}

func (h *MandatesHandler) ListMandates(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query(`
		SELECT id, customer_id, total_amount, installment_amount,
		       start_date, end_date, frequency, frequency_type,
		       status, created_at
		FROM mandates
		ORDER BY created_at DESC
	`)
	if err != nil {
		http.Error(w, "failed to fetch mandates", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var out []Mandate
	for rows.Next() {
		var m Mandate
		if err := rows.Scan(
			&m.ID,
			&m.CustomerID,
			&m.TotalAmount,
			&m.InstallmentAmount,
			&m.StartDate,
			&m.EndDate,
			&m.Frequency,
			&m.FrequencyType,
			&m.Status,
			&m.CreatedAt,
		); err != nil {
			http.Error(w, "scan error", http.StatusInternalServerError)
			return
		}
		out = append(out, m)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(out)
}

/* =========================================================
   CREATE MANDATE
========================================================= */

type CreateMandateRequest struct {
	CustomerID        int     `json:"customer_id"`
	TotalAmount       float64 `json:"total_amount"`
	InstallmentAmount float64 `json:"installment_amount"`
	StartDate         string  `json:"start_date"`
	EndDate           string  `json:"end_date"`
	Frequency         int     `json:"frequency"`
	FrequencyType     string  `json:"frequency_type"`
	PhoneNumber       string  `json:"phone_number"`
	DebitAccount      string  `json:"debit_account"`
	BillDetails       string  `json:"bill_details"`
	CreatedBy         int     `json:"created_by"` // Optionally allow frontend to supply, but will override from JWT
}

func (h *MandatesHandler) CreateMandate(w http.ResponseWriter, r *http.Request) {
	var req CreateMandateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}
	// Extract user id from JWT using secret from config
	userID := 0
	authHeader := r.Header.Get("Authorization")
	jwtSecret := loadJWTSecret(h.DB)
	if strings.HasPrefix(authHeader, "Bearer ") {
		tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
		token, _ := jwt.Parse(tokenStr, func(token *jwt.Token) (interface{}, error) {
			return []byte(jwtSecret), nil
		})
		if claims, ok := token.Claims.(jwt.MapClaims); ok && token.Valid {
			if sub, ok := claims["sub"].(float64); ok {
				userID = int(sub)
			}
		}
	}
	if userID == 0 {
		http.Error(w, "unauthenticated", http.StatusUnauthorized)
		return
	}

	cfg := loadCRDBConfig(h.DB)
	requestID := uuid.New().String()

	// Use last 4 digits of debit account for checksum
	debitLast4 := req.DebitAccount
	if len(debitLast4) > 4 {
		debitLast4 = debitLast4[len(debitLast4)-4:]
	}
	inputForHashing := requestID + debitLast4 + cfg.PartnerID + cfg.HashingSalt
	hash := sha256.Sum256([]byte(inputForHashing))
	checksum := hex.EncodeToString(hash[:])

	// Use struct with PascalCase JSON tags to match CRDB API
	type crdbMandateRequest struct {
		PartnerId         string `json:"PartnerId"`
		Checksum          string `json:"Checksum"`
		PhoneNumber       string `json:"PhoneNumber"`
		DebitAccount      string `json:"DebitAccount"`
		TotalAmount       string `json:"TotalAmount"`
		InstallmentAmount string `json:"InstallmentAmount"`
		StartDate         string `json:"StartDate"`
		EndDate           string `json:"EndDate"`
		Frequency         string `json:"Frequency"`
		FrequencyType     string `json:"FrequencyType"`
		BillDetails       string `json:"BillDetails"`
	}
	payload := crdbMandateRequest{
		PartnerId:         cfg.PartnerID,
		Checksum:          checksum,
		PhoneNumber:       req.PhoneNumber,
		DebitAccount:      req.DebitAccount,
		TotalAmount:       fmt.Sprintf("%.2f", req.TotalAmount),
		InstallmentAmount: fmt.Sprintf("%.2f", req.InstallmentAmount),
		StartDate:         req.StartDate,
		EndDate:           req.EndDate,
		Frequency:         fmt.Sprintf("%d", req.Frequency),
		FrequencyType:     req.FrequencyType,
		BillDetails:       req.BillDetails,
	}
	body, _ := json.Marshal(payload)

	httpReq, _ := http.NewRequest(
		http.MethodPost,
		cfg.SimbankingEP,
		bytes.NewBuffer(body),
	)
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	token, err := tokenManager.GetToken()
	if err != nil {
		http.Error(w, "failed to get CRDB token", http.StatusBadGateway)
		return
	}
	httpReq.Header.Set("Authorization", "Bearer "+token)
	httpReq.Header.Set("RequestId", requestID)
	httpReq.Header.Set("AppVersion", "3.0.0")
	httpReq.Header.Set("AppId", "INTERNET")
	httpReq.Header.Set("Channel", "IB")

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		http.Error(w, "CRDB unreachable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	rawResp, _ := io.ReadAll(resp.Body)

	// Build curl command for frontend display
	curlCmd := fmt.Sprintf(
		"curl -X POST '%s' \\\n+  -H 'Content-Type: application/json' \\\n+  -H 'Accept: application/json' \\\n+  -H 'Authorization: Bearer %s' \\\n+  -H 'RequestId: %s' \\\n+  -H 'AppVersion: 3.0.0' \\\n+  -H 'AppId: INTERNET' \\\n+  -H 'Channel: IB' \\\n+  -d '%s'",
		cfg.SimbankingEP,
		token,
		requestID,
		string(body),
	)
	appendCrdbCallLog(crdbCallLog{
		Time:        time.Now(),
		URL:         cfg.SimbankingEP,
		Checksum:    checksum,
		RequestBody: string(body),
		Curl:        curlCmd,
		HTTPStatus:  resp.StatusCode,
		RawResponse: string(rawResp),
	})

	if resp.StatusCode != http.StatusOK {
		http.Error(w, "CRDB rejected mandate", http.StatusBadRequest)
		return
	}

	// Debug: log what is being inserted
	fmt.Printf("[MANDATE INSERT] customer_id=%v, total_amount=%v, installment_amount=%v, start_date=%v, end_date=%v, frequency=%v, frequency_type=%v, request_id=%v\n",
		req.CustomerID,
		req.TotalAmount,
		req.InstallmentAmount,
		convertDDMMYYYYToISO(req.StartDate),
		convertDDMMYYYYToISO(req.EndDate),
		req.Frequency,
		req.FrequencyType,
		requestID,
	)

	_, err = h.DB.Exec(`
		INSERT INTO mandates (
			customer_id, total_amount, installment_amount,
			start_date, end_date, frequency, frequency_type,
			bill_details, status, created_by, created_at, request_id
		) VALUES (?,?,?,?,?,?,?,?,?,'Waiting Approval',?,NOW(),?)
	`,
		req.CustomerID,
		req.TotalAmount,
		req.InstallmentAmount,
		convertDDMMYYYYToISO(req.StartDate),
		convertDDMMYYYYToISO(req.EndDate),
		req.Frequency,
		req.FrequencyType,
		req.BillDetails,
		userID,
		requestID,
	)

	if err != nil {
		fmt.Printf("[MANDATE INSERT ERROR] %v\n", err)
		http.Error(w, "db insert failed", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":     "SUCCESS",
		"request_id": requestID,
	})
}

func loadJWTSecret(db *sql.DB) string {
	// If you have a global config, use that instead of DB
	// Here, we just call LoadConfig from config.go
	// You may want to optimize this to avoid loading config on every request
	cfg := LoadConfig()
	return cfg.JWTSecret
}

	cfg := loadCRDBConfig(h.DB)
	requestID := uuid.New().String()

	// Use last 4 digits of debit account for checksum
	debitLast4 := req.DebitAccount
	if len(debitLast4) > 4 {
		debitLast4 = debitLast4[len(debitLast4)-4:]
	}
	inputForHashing := requestID + debitLast4 + cfg.PartnerID + cfg.HashingSalt
	hash := sha256.Sum256([]byte(inputForHashing))
	checksum := hex.EncodeToString(hash[:])


	       // Use struct with PascalCase JSON tags to match CRDB API
	       type crdbMandateRequest struct {
		       PartnerId         string `json:"PartnerId"`
		       Checksum          string `json:"Checksum"`
		       PhoneNumber       string `json:"PhoneNumber"`
		       DebitAccount      string `json:"DebitAccount"`
		       TotalAmount       string `json:"TotalAmount"`
		       InstallmentAmount string `json:"InstallmentAmount"`
		       StartDate         string `json:"StartDate"`
		       EndDate           string `json:"EndDate"`
		       Frequency         string `json:"Frequency"`
		       FrequencyType     string `json:"FrequencyType"`
		       BillDetails       string `json:"BillDetails"`
	       }
	       payload := crdbMandateRequest{
		       PartnerId:         cfg.PartnerID,
		       Checksum:          checksum,
		       PhoneNumber:       req.PhoneNumber,
		       DebitAccount:      req.DebitAccount,
		       TotalAmount:       fmt.Sprintf("%.2f", req.TotalAmount),
		       InstallmentAmount: fmt.Sprintf("%.2f", req.InstallmentAmount),
		       StartDate:         req.StartDate,
		       EndDate:           req.EndDate,
		       Frequency:         fmt.Sprintf("%d", req.Frequency),
		       FrequencyType:     req.FrequencyType,
		       BillDetails:       req.BillDetails,
	       }
	       body, _ := json.Marshal(payload)

	httpReq, _ := http.NewRequest(
		http.MethodPost,
		cfg.SimbankingEP,
		bytes.NewBuffer(body),
	)
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	       token, err := tokenManager.GetToken()
	       if err != nil {
		       http.Error(w, "failed to get CRDB token", http.StatusBadGateway)
		       return
	       }
	       httpReq.Header.Set("Authorization", "Bearer "+token)
	httpReq.Header.Set("RequestId", requestID)
	httpReq.Header.Set("AppVersion", "3.0.0")
	httpReq.Header.Set("AppId", "INTERNET")
	httpReq.Header.Set("Channel", "IB")

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		http.Error(w, "CRDB unreachable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	rawResp, _ := io.ReadAll(resp.Body)

	       // Build curl command for frontend display
	       curlCmd := fmt.Sprintf(
		       "curl -X POST '%s' \\\n+  -H 'Content-Type: application/json' \\\n+  -H 'Accept: application/json' \\\n+  -H 'Authorization: Bearer %s' \\\n+  -H 'RequestId: %s' \\\n+  -H 'AppVersion: 3.0.0' \\\n+  -H 'AppId: INTERNET' \\\n+  -H 'Channel: IB' \\\n+  -d '%s'",
		       cfg.SimbankingEP,
		       token,
		       requestID,
		       string(body),
	       )
	       appendCrdbCallLog(crdbCallLog{
		       Time:        time.Now(),
		       URL:         cfg.SimbankingEP,
		       Checksum:    checksum,
		       RequestBody: string(body),
		       Curl:        curlCmd,
		       HTTPStatus:  resp.StatusCode,
		       RawResponse: string(rawResp),
	       })

	if resp.StatusCode != http.StatusOK {
		http.Error(w, "CRDB rejected mandate", http.StatusBadRequest)
		return
	}


	       // Debug: log what is being inserted
	       fmt.Printf("[MANDATE INSERT] customer_id=%v, total_amount=%v, installment_amount=%v, start_date=%v, end_date=%v, frequency=%v, frequency_type=%v, request_id=%v\n",
		       req.CustomerID,
		       req.TotalAmount,
		       req.InstallmentAmount,
		       convertDDMMYYYYToISO(req.StartDate),
		       convertDDMMYYYYToISO(req.EndDate),
		       req.Frequency,
		       req.FrequencyType,
		       requestID,
	       )

		   _, err = h.DB.Exec(`
			   INSERT INTO mandates (
				   customer_id, total_amount, installment_amount,
				   start_date, end_date, frequency, frequency_type,
				   bill_details, status, created_by, created_at, request_id
			   ) VALUES (?,?,?,?,?,?,?,?,?,'Waiting Approval',?,NOW(),?)
		   `,
			   req.CustomerID,
			   req.TotalAmount,
			   req.InstallmentAmount,
			   convertDDMMYYYYToISO(req.StartDate),
			   convertDDMMYYYYToISO(req.EndDate),
			   req.Frequency,
			   req.FrequencyType,
			   req.BillDetails,
			   userID,
			   requestID,
		   )

	       if err != nil {
		       fmt.Printf("[MANDATE INSERT ERROR] %v\n", err)
		       http.Error(w, "db insert failed", http.StatusInternalServerError)
		       return
	       }

	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":     "SUCCESS",
		"request_id": requestID,
	})
}

/* =========================================================
   LIQUIDATE MANDATE
========================================================= */

type LiquidateMandateRequest struct {
	MandateID int `json:"mandate_id"`
}

func (h *MandatesHandler) LiquidateMandate(w http.ResponseWriter, r *http.Request) {
	var req LiquidateMandateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.MandateID == 0 {
		http.Error(w, "mandate_id required", http.StatusBadRequest)
		return
	}

	h.liquidationMu.Lock()
	if h.liquidationPending == nil {
		h.liquidationPending = make(map[int]time.Time)
	}
	h.liquidationPending[req.MandateID] = time.Now()
	h.liquidationMu.Unlock()

	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":      true,
		"message": "liquidation request received",
	})
}

/* =========================================================
   CRDB CALLBACK
========================================================= */

type CrdbCallbackPayload struct {
	RequestId string `json:"requestId"`
	Status    string `json:"status"`
}

func (h *MandatesHandler) CrdbCallback(w http.ResponseWriter, r *http.Request) {
	var payload CrdbCallbackPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, "invalid callback", http.StatusBadRequest)
		return
	}

	// Extend logic later (approve/reject/update mandate)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":         true,
		"requestId":  payload.RequestId,
		"receivedAt": time.Now(),
	})
}

/* =========================================================
   RECENT CRDB CALLS
========================================================= */

func (h *MandatesHandler) RecentCrdbCalls(w http.ResponseWriter, r *http.Request) {
	crdbCallLogsMu.Lock()
	defer crdbCallLogsMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(crdbCallLogs)
}