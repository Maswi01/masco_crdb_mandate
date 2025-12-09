package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)

type AuthHandler struct {
	DB        *sql.DB
	JWTSecret []byte
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type LoginResponse struct {
	Token       string   `json:"token"`
	Email       string   `json:"email"`
	FirstName   string   `json:"first_name"`
	LastName    string   `json:"last_name"`
	Permissions []string `json:"permissions"`
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	const qUser = `
		SELECT id, first_name, last_name, email, password_hash
		FROM users
		WHERE email = ? AND status = 'Active' AND deleted_at IS NULL
		LIMIT 1;
	`
	var (
		userID                     int
		firstName, lastName, email string
		passwordHash               string
	)
	err := h.DB.QueryRow(qUser, req.Email).Scan(&userID, &firstName, &lastName, &email, &passwordHash)
	if err == sql.ErrNoRows {
		http.Error(w, "invalid credentials", http.StatusUnauthorized)
		return
	} else if err != nil {
		http.Error(w, "error fetching user", http.StatusInternalServerError)
		return
	}

	// Verify password using bcrypt hash stored in password_hash
	if err := bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(req.Password)); err != nil {
		http.Error(w, "invalid credentials", http.StatusUnauthorized)
		return
	}

	const qPerms = `
		SELECT p.permission_code
		FROM permissions p
		JOIN user_permissions up ON up.permission_id = p.id
		WHERE up.user_id = ?;
	`
	rows, err := h.DB.Query(qPerms, userID)
	if err != nil {
		http.Error(w, "error fetching permissions", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var perms []string
	for rows.Next() {
		var c string
		if err := rows.Scan(&c); err != nil {
			http.Error(w, "error scanning permission", http.StatusInternalServerError)
			return
		}
		perms = append(perms, c)
	}

	claims := jwt.MapClaims{
		"sub":   userID,
		"email": email,
		"exp":   time.Now().Add(8 * time.Hour).Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString(h.JWTSecret)
	if err != nil {
		http.Error(w, "error issuing token", http.StatusInternalServerError)
		return
	}

	resp := LoginResponse{
		Token:       signed,
		Email:       email,
		FirstName:   firstName,
		LastName:    lastName,
		Permissions: perms,
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}
