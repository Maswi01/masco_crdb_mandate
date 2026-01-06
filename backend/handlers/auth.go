package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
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

type RoleInfo struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type LoginResponse struct {
	Token          string     `json:"token"`
	Email          string     `json:"email"`
	FirstName      string     `json:"first_name"`
	LastName       string     `json:"last_name"`
	BranchID       int        `json:"branch_id"`
	BranchName     string     `json:"branch_name"`
	Permissions    []string   `json:"permissions"`
	Roles          []RoleInfo `json:"roles"`
	BranchIDs      []int      `json:"branch_ids"`
	HasAllBranches bool       `json:"has_all_branches"`
}

type ChangePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	const qUser = `
		SELECT u.id, u.first_name, u.last_name, u.email, u.password_hash,
		       COALESCE(b.id, 0) AS branch_id,
		       COALESCE(b.branch_name, '') AS branch_name
		FROM users u
		LEFT JOIN branches b ON u.branch_id = b.id
		WHERE u.email = ? AND u.status = 'Active' AND u.deleted_at IS NULL
		LIMIT 1;
	`
	var (
		userID                     int
		firstName, lastName, email string
		passwordHash               string
		branchID                   int
		branchName                 string
	)
	err := h.DB.QueryRow(qUser, req.Email).Scan(&userID, &firstName, &lastName, &email, &passwordHash, &branchID, &branchName)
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

	// Get user roles
	roles := []RoleInfo{}
	roleRows, err := h.DB.Query(`
		SELECT r.id, r.name
		FROM user_roles ur
		JOIN roles r ON ur.role_id = r.id
		WHERE ur.user_id = ?
		ORDER BY r.id
	`, userID)
	if err == nil {
		defer roleRows.Close()
		for roleRows.Next() {
			var role RoleInfo
			if roleRows.Scan(&role.ID, &role.Name) == nil {
				roles = append(roles, role)
			}
		}
	}

	// Get all permissions from user's roles (DISTINCT)
	perms := []string{}
	permRows, err := h.DB.Query(`
		SELECT DISTINCT CONCAT(p.resource, '.', p.action) as permission_code
		FROM user_roles ur
		JOIN role_permissions rp ON ur.role_id = rp.role_id
		JOIN permissions p ON rp.permission_id = p.id
		WHERE ur.user_id = ?
		ORDER BY permission_code
	`, userID)
	if err == nil {
		defer permRows.Close()
		for permRows.Next() {
			var perm string
			if permRows.Scan(&perm) == nil {
				perms = append(perms, perm)
			} else {
				log.Printf("login perms scan error for user %d", userID)
			}
		}
	} else {
		log.Printf("login perms query error for user %d: %v", userID, err)
	}
	log.Printf("login perms for user %d: %v", userID, perms)

	// Role-based branch access rules:
	// - System admin, Director: all branches
	// - Zonal: multiple branches as assigned (if none assigned, treat as all)
	// - Staff, Branch Manager: single branch only
	branchIDs := []int{}
	hasAllBranches := false

	// Collect role names in lower-case
	roleNames := make([]string, 0, len(roles))
	for _, r := range roles {
		roleNames = append(roleNames, strings.ToLower(strings.TrimSpace(r.Name)))
	}

	// Helper: check if any role matches
	hasRole := func(name string) bool {
		name = strings.ToLower(strings.TrimSpace(name))
		for _, rn := range roleNames {
			if rn == name {
				return true
			}
		}
		return false
	}

	if hasRole("system admin") || hasRole("director") {
		hasAllBranches = true
		branchIDs = []int{}
	} else if hasRole("zonal") {
		// Read assigned branches from user_branch_access
		rows, err := h.DB.Query(`SELECT branch_id FROM user_branch_access WHERE user_id = ? AND branch_id IS NOT NULL`, userID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var bid int
				if rows.Scan(&bid) == nil {
					branchIDs = append(branchIDs, bid)
				}
			}
		}
		// If none assigned, grant all
		if len(branchIDs) == 0 {
			hasAllBranches = true
		}
	} else {
		// Staff / Branch Manager: own branch only
		if branchID > 0 {
			branchIDs = []int{branchID}
		} else {
			branchIDs = []int{}
		}
	}

	claims := jwt.MapClaims{
		"user_id": userID,
		"sub":     userID,
		"email":   email,
		"exp":     time.Now().Add(8 * time.Hour).Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString(h.JWTSecret)
	if err != nil {
		http.Error(w, "error issuing token", http.StatusInternalServerError)
		return
	}

	resp := LoginResponse{
		Token:          signed,
		Email:          email,
		FirstName:      firstName,
		LastName:       lastName,
		BranchID:       branchID,
		BranchName:     branchName,
		Permissions:    perms,
		Roles:          roles,
		BranchIDs:      branchIDs,
		HasAllBranches: hasAllBranches,
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// ChangePassword allows the currently authenticated user to change their own password.
func (h *AuthHandler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	// Extract and verify Bearer token
	authHeader := r.Header.Get("Authorization")
	if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
		http.Error(w, "missing or invalid authorization header", http.StatusUnauthorized)
		return
	}

	tokenString := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	if tokenString == "" {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	token, err := jwt.Parse(tokenString, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return h.JWTSecret, nil
	})
	if err != nil || !token.Valid {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		http.Error(w, "invalid token claims", http.StatusUnauthorized)
		return
	}

	sub, ok := claims["sub"]
	if !ok {
		http.Error(w, "missing subject in token", http.StatusUnauthorized)
		return
	}

	var userID int
	switch v := sub.(type) {
	case float64:
		userID = int(v)
	case int:
		userID = v
	default:
		http.Error(w, "invalid subject in token", http.StatusUnauthorized)
		return
	}

	var req ChangePasswordRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.CurrentPassword == "" || req.NewPassword == "" {
		http.Error(w, "current_password and new_password are required", http.StatusBadRequest)
		return
	}

	// Load current password hash for this user
	const q = `SELECT password_hash FROM users WHERE id = ? AND status = 'Active' AND deleted_at IS NULL`
	var existingHash string
	if err := h.DB.QueryRow(q, userID).Scan(&existingHash); err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, "user not found", http.StatusNotFound)
			return
		}
		http.Error(w, "error fetching user", http.StatusInternalServerError)
		return
	}

	// Verify current password
	if err := bcrypt.CompareHashAndPassword([]byte(existingHash), []byte(req.CurrentPassword)); err != nil {
		http.Error(w, "current password is incorrect", http.StatusUnauthorized)
		return
	}

	// Hash and update to new password
	newHash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), bcrypt.DefaultCost)
	if err != nil {
		http.Error(w, "failed to hash password", http.StatusInternalServerError)
		return
	}

	const updateQ = `UPDATE users SET password_hash = ? WHERE id = ?;`
	if _, err := h.DB.Exec(updateQ, string(newHash), userID); err != nil {
		http.Error(w, "failed to update password", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": true})
}
