package handlers

import (
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"golang.org/x/crypto/bcrypt"
)

type UsersHandler struct {
	DB          *sql.DB
	AuditLogger *AuditLogger
}

type CreateUserRequest struct {
	FirstName   string   `json:"first_name"`
	LastName    string   `json:"last_name"`
	Email       string   `json:"email"`
	BranchID    int      `json:"branch_id"`
	Permissions []string `json:"permissions"`
}

type UpdateUserStatusRequest struct {
	Status string `json:"status"`
}

type UpdateUserPermissionsRequest struct {
	Permissions []string `json:"permissions"`
}

// ListUsers returns all non-deleted users with basic info and permissions.
func (h *UsersHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	const q = `
		SELECT u.id, u.first_name, u.last_name, u.email,
		       COALESCE(b.branch_name, '') AS branch_name,
		       u.status, u.created_at, COALESCE(creator.first_name, ''), COALESCE(creator.last_name, '')
		FROM users u
		LEFT JOIN branches b ON u.branch_id = b.id
		LEFT JOIN users creator ON u.created_by = creator.id
		WHERE u.deleted_at IS NULL;
    `

	rows, err := h.DB.Query(q)
	if err != nil {
		http.Error(w, "failed to query users", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	// map of userID -> *userRow for JSON response
	type userRow struct {
		ID          int       `json:"id"`
		FirstName   string    `json:"first_name"`
		LastName    string    `json:"last_name"`
		Email       string    `json:"email"`
		BranchName  string    `json:"branch_name"`
		Status      string    `json:"status"`
		CreatedAt   time.Time `json:"created_at"`
		CreatedBy   string    `json:"created_by"`
		Permissions []string  `json:"permissions"`
	}

	usersMap := make(map[int]*userRow)

	for rows.Next() {
		var u userRow
		var creatorFirst, creatorLast string
		var createdAt sql.NullTime

		if err := rows.Scan(
			&u.ID,
			&u.FirstName,
			&u.LastName,
			&u.Email,
			&u.BranchName,
			&u.Status,
			&createdAt,
			&creatorFirst,
			&creatorLast,
		); err != nil {
			log.Printf("ListUsers scan error: %v", err)
			http.Error(w, "failed to scan user", http.StatusInternalServerError)
			return
		}

		if createdAt.Valid {
			u.CreatedAt = createdAt.Time
		} else {
			u.CreatedAt = time.Time{}
		}

		u.CreatedBy = creatorFirst + " " + creatorLast
		u.Permissions = []string{}
		usersMap[u.ID] = &u
	}

	// load permissions for all users in one query
	const qPerms = `
        SELECT up.user_id, p.permission_code
        FROM user_permissions up
        JOIN permissions p ON up.permission_id = p.id;
    `
	permRows, err := h.DB.Query(qPerms)
	if err == nil {
		defer permRows.Close()
		for permRows.Next() {
			var userID int
			var code string
			if err := permRows.Scan(&userID, &code); err != nil {
				continue
			}
			if u, ok := usersMap[userID]; ok {
				u.Permissions = append(u.Permissions, code)
			}
		}
	}

	var result []userRow
	for _, u := range usersMap {
		result = append(result, *u)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(result)
}

// CreateUser creates a new user with a default password and assigns permissions.
func (h *UsersHandler) CreateUser(w http.ResponseWriter, r *http.Request) {
	var req CreateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.FirstName == "" || req.LastName == "" || req.Email == "" || req.BranchID == 0 {
		http.Error(w, "missing required fields", http.StatusBadRequest)
		return
	}

	// default password: user must change later; in real system generate random
	defaultPassword := "ChangeMe123!" // TODO: replace with secure random generator
	hash, err := bcrypt.GenerateFromPassword([]byte(defaultPassword), bcrypt.DefaultCost)
	if err != nil {
		http.Error(w, "failed to hash password", http.StatusInternalServerError)
		return
	}

	tx, err := h.DB.Begin()
	if err != nil {
		http.Error(w, "failed to begin tx", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	const insertUser = `
        INSERT INTO users (first_name, last_name, email, branch_id, password_hash, status, created_at)
        VALUES (?, ?, ?, ?, ?, 'Active', NOW());
    `
	res, err := tx.Exec(insertUser, req.FirstName, req.LastName, req.Email, req.BranchID, string(hash))
	if err != nil {
		http.Error(w, "failed to create user", http.StatusInternalServerError)
		return
	}
	userID, err := res.LastInsertId()
	if err != nil {
		http.Error(w, "failed to read user id", http.StatusInternalServerError)
		return
	}

	if len(req.Permissions) > 0 {
		// insert permissions
		const qPermID = `SELECT id FROM permissions WHERE permission_code = ? LIMIT 1;`
		const insertUserPerm = `INSERT INTO user_permissions (user_id, permission_id) VALUES (?, ?);`
		for _, code := range req.Permissions {
			var permID int
			if err := tx.QueryRow(qPermID, code).Scan(&permID); err != nil {
				continue
			}
			if _, err := tx.Exec(insertUserPerm, userID, permID); err != nil {
				continue
			}
		}
	}

	// No need to insert into user_branch_access - branch access is determined by user's branch_id
	// HQ users get all branches automatically, others get their own branch

	if err := tx.Commit(); err != nil {
		http.Error(w, "failed to commit tx", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"id":         userID,
		"email":      req.Email,
		"first_name": req.FirstName,
		"last_name":  req.LastName,
	})
}

// UpdateUser updates a user's basic information (name, email, branch).
func (h *UsersHandler) UpdateUser(w http.ResponseWriter, r *http.Request) {
	userID := chi.URLParam(r, "id")
	if userID == "" {
		http.Error(w, "missing user id", http.StatusBadRequest)
		return
	}

	var req CreateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.FirstName == "" || req.LastName == "" || req.Email == "" {
		http.Error(w, "missing required fields", http.StatusBadRequest)
		return
	}

	const q = `
		UPDATE users 
		SET first_name = ?, last_name = ?, email = ?, branch_id = ? 
		WHERE id = ?;
	`
	if _, err := h.DB.Exec(q, req.FirstName, req.LastName, req.Email, req.BranchID, userID); err != nil {
		http.Error(w, "failed to update user", http.StatusInternalServerError)
		return
	}

	if h.AuditLogger != nil {
		uid, _ := strconv.Atoi(userID)
		_ = h.AuditLogger.LogActionJSON(0, "UPDATE_USER", "users", uid, nil, req, GetIPAddress(r))
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

// UpdateUserStatus sets a user's status (e.g., Active / Blocked).
func (h *UsersHandler) UpdateUserStatus(w http.ResponseWriter, r *http.Request) {
	userID := chi.URLParam(r, "id")
	if userID == "" {
		http.Error(w, "missing user id", http.StatusBadRequest)
		return
	}

	var req UpdateUserStatusRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.Status == "" {
		http.Error(w, "status is required", http.StatusBadRequest)
		return
	}

	const q = `UPDATE users SET status = ? WHERE id = ?;`
	if _, err := h.DB.Exec(q, req.Status, userID); err != nil {
		http.Error(w, "failed to update status", http.StatusInternalServerError)
		return
	}

	if h.AuditLogger != nil {
		uid, _ := strconv.Atoi(userID)
		_ = h.AuditLogger.LogAction(0, "UPDATE_USER_STATUS", "users", uid, "", req.Status, GetIPAddress(r))
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

// UpdateUserPermissions replaces a user's permissions with the provided list of permission codes.
func (h *UsersHandler) UpdateUserPermissions(w http.ResponseWriter, r *http.Request) {
	userID := chi.URLParam(r, "id")
	if userID == "" {
		http.Error(w, "missing user id", http.StatusBadRequest)
		return
	}

	var req UpdateUserPermissionsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	tx, err := h.DB.Begin()
	if err != nil {
		http.Error(w, "failed to begin tx", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// Clear existing permissions
	const deletePerms = `DELETE FROM user_permissions WHERE user_id = ?;`
	if _, err := tx.Exec(deletePerms, userID); err != nil {
		http.Error(w, "failed to clear permissions", http.StatusInternalServerError)
		return
	}

	// Re-insert based on provided permission codes
	const qPermID = `SELECT id FROM permissions WHERE permission_code = ? LIMIT 1;`
	const insertUserPerm = `INSERT INTO user_permissions (user_id, permission_id) VALUES (?, ?);`
	for _, code := range req.Permissions {
		var permID int
		if err := tx.QueryRow(qPermID, code).Scan(&permID); err != nil {
			// Unknown permission code; skip it silently
			continue
		}
		if _, err := tx.Exec(insertUserPerm, userID, permID); err != nil {
			// If one insert fails, skip and continue with others
			continue
		}
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "failed to commit tx", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

// ResetUserPassword resets a user's password to a default temporary value.
func (h *UsersHandler) ResetUserPassword(w http.ResponseWriter, r *http.Request) {
	userID := chi.URLParam(r, "id")
	if userID == "" {
		http.Error(w, "missing user id", http.StatusBadRequest)
		return
	}

	// In a real system, generate a secure random password and email it.
	newPassword := "Temp1234!" // TODO: replace with secure generator
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		http.Error(w, "failed to hash password", http.StatusInternalServerError)
		return
	}

	const q = `UPDATE users SET password_hash = ? WHERE id = ?;`
	if _, err := h.DB.Exec(q, string(hash), userID); err != nil {
		http.Error(w, "failed to reset password", http.StatusInternalServerError)
		return
	}

	if h.AuditLogger != nil {
		uid, _ := strconv.Atoi(userID)
		_ = h.AuditLogger.LogAction(0, "RESET_USER_PASSWORD", "users", uid, "", "Password reset", GetIPAddress(r))
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":                 true,
		"temporary_password": newPassword,
	})
}
