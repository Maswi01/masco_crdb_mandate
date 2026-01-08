package handlers

import (
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
)

type RolesHandler struct {
	DB *sql.DB
}

type Role struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	IsSystem    bool   `json:"is_system"`
	CreatedAt   string `json:"created_at"`
}

type Permission struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	Resource    string `json:"resource"`
	Action      string `json:"action"`
	Description string `json:"description"`
}

type RoleWithPermissions struct {
	Role        Role         `json:"role"`
	Permissions []Permission `json:"permissions"`
}

func (h *RolesHandler) ListRoles(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query("SELECT id, name, description, is_system, created_at FROM roles ORDER BY id ASC")
	if err != nil {
		http.Error(w, "failed to fetch roles", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var roles []Role
	for rows.Next() {
		var role Role
		if err := rows.Scan(&role.ID, &role.Name, &role.Description, &role.IsSystem, &role.CreatedAt); err == nil {
			roles = append(roles, role)
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(roles)
}

func (h *RolesHandler) GetRolePermissions(w http.ResponseWriter, r *http.Request) {
	roleID := chi.URLParam(r, "id")

	var role Role
	err := h.DB.QueryRow("SELECT id, name, description, is_system, created_at FROM roles WHERE id = ?", roleID).Scan(&role.ID, &role.Name, &role.Description, &role.IsSystem, &role.CreatedAt)
	if err != nil {
		http.Error(w, "role not found", http.StatusNotFound)
		return
	}

	rows, err := h.DB.Query("SELECT p.id, p.name, p.resource, p.action, p.description FROM permissions p INNER JOIN role_permissions rp ON p.id = rp.permission_id WHERE rp.role_id = ? ORDER BY p.resource, p.action", roleID)
	if err != nil {
		http.Error(w, "failed to fetch permissions", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var permissions []Permission
	for rows.Next() {
		var perm Permission
		if err := rows.Scan(&perm.ID, &perm.Name, &perm.Resource, &perm.Action, &perm.Description); err == nil {
			permissions = append(permissions, perm)
		}
	}

	result := RoleWithPermissions{Role: role, Permissions: permissions}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(result)
}

func (h *RolesHandler) ListPermissions(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query("SELECT id, name, resource, action, description FROM permissions ORDER BY resource, action")
	if err != nil {
		http.Error(w, "failed to fetch permissions", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var permissions []Permission
	for rows.Next() {
		var perm Permission
		if err := rows.Scan(&perm.ID, &perm.Name, &perm.Resource, &perm.Action, &perm.Description); err == nil {
			permissions = append(permissions, perm)
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(permissions)
}

func (h *RolesHandler) CreateRole(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name        string `json:"name"`
		Description string `json:"description"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	result, err := h.DB.Exec("INSERT INTO roles (name, description, is_system) VALUES (?, ?, FALSE)", req.Name, req.Description)
	if err != nil {
		http.Error(w, "failed to create role", http.StatusInternalServerError)
		return
	}

	id, _ := result.LastInsertId()

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"id": id, "message": "Role created successfully"})
}

func (h *RolesHandler) UpdateRolePermissions(w http.ResponseWriter, r *http.Request) {
	roleID := chi.URLParam(r, "id")

	var req struct {
		PermissionIDs []int `json:"permission_ids"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	var isSystem bool
	err := h.DB.QueryRow("SELECT is_system FROM roles WHERE id = ?", roleID).Scan(&isSystem)
	if err != nil {
		http.Error(w, "role not found", http.StatusNotFound)
		return
	}

	if isSystem {
		http.Error(w, "cannot modify system roles", http.StatusForbidden)
		return
	}

	_, err = h.DB.Exec("DELETE FROM role_permissions WHERE role_id = ?", roleID)
	if err != nil {
		http.Error(w, "failed to update permissions", http.StatusInternalServerError)
		return
	}

	for _, permID := range req.PermissionIDs {
		_, err = h.DB.Exec("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)", roleID, permID)
		if err != nil {
			http.Error(w, "failed to update permissions", http.StatusInternalServerError)
			return
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"message": "Role permissions updated successfully"})
}

func (h *RolesHandler) DeleteRole(w http.ResponseWriter, r *http.Request) {
	roleID := chi.URLParam(r, "id")

	var isSystem bool
	err := h.DB.QueryRow("SELECT is_system FROM roles WHERE id = ?", roleID).Scan(&isSystem)
	if err != nil {
		http.Error(w, "role not found", http.StatusNotFound)
		return
	}

	if isSystem {
		http.Error(w, "cannot delete system roles", http.StatusForbidden)
		return
	}

	_, err = h.DB.Exec("DELETE FROM roles WHERE id = ?", roleID)
	if err != nil {
		http.Error(w, "failed to delete role", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"message": "Role deleted successfully"})
}

func (h *RolesHandler) GetUserRolesAndPermissions(w http.ResponseWriter, r *http.Request) {
	userIDStr := chi.URLParam(r, "id")
	userID, _ := strconv.Atoi(userIDStr)

	roleRows, err := h.DB.Query("SELECT r.id, r.name, r.description, r.is_system FROM roles r INNER JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?", userID)
	if err != nil {
		http.Error(w, "failed to fetch user roles", http.StatusInternalServerError)
		return
	}
	defer roleRows.Close()

	var roles []Role
	for roleRows.Next() {
		var role Role
		if err := roleRows.Scan(&role.ID, &role.Name, &role.Description, &role.IsSystem); err == nil {
			roles = append(roles, role)
		}
	}

	permRows, err := h.DB.Query("SELECT DISTINCT p.id, p.name, p.resource, p.action, p.description FROM permissions p INNER JOIN role_permissions rp ON p.id = rp.permission_id INNER JOIN user_roles ur ON rp.role_id = ur.role_id WHERE ur.user_id = ? ORDER BY p.resource, p.action", userID)
	if err != nil {
		http.Error(w, "failed to fetch user permissions", http.StatusInternalServerError)
		return
	}
	defer permRows.Close()

	var permissions []Permission
	for permRows.Next() {
		var perm Permission
		if err := permRows.Scan(&perm.ID, &perm.Name, &perm.Resource, &perm.Action, &perm.Description); err == nil {
			permissions = append(permissions, perm)
		}
	}

	branchRows, err := h.DB.Query(`
		SELECT b.id, b.branch_code 
		FROM users u 
		JOIN branches b ON u.branch_id = b.id 
		WHERE u.id = ?
	`, userID)
	if err != nil {
		http.Error(w, "failed to fetch branch access", http.StatusInternalServerError)
		return
	}
	defer branchRows.Close()

	var branchIDs []interface{}
	hasAllBranches := false

	if branchRows.Next() {
		var branchID int
		var branchCode string
		if err := branchRows.Scan(&branchID, &branchCode); err == nil {
			if branchCode == "HQ" {
				hasAllBranches = true
				branchIDs = []interface{}{} // Empty for HQ = all branches
			} else {
				branchIDs = []interface{}{branchID}
			}
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"roles": roles, "permissions": permissions, "branch_ids": branchIDs, "has_all_branches": hasAllBranches})
}

func (h *RolesHandler) UpdateUserRoles(w http.ResponseWriter, r *http.Request) {
	userIDStr := chi.URLParam(r, "id")
	userID, _ := strconv.Atoi(userIDStr)

	var req struct {
		RoleIDs []int `json:"role_ids"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	_, err := h.DB.Exec("DELETE FROM user_roles WHERE user_id = ?", userID)
	if err != nil {
		http.Error(w, "failed to update user roles", http.StatusInternalServerError)
		return
	}

	for _, roleID := range req.RoleIDs {
		_, err = h.DB.Exec("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", userID, roleID)
		if err != nil {
			http.Error(w, "failed to update user roles", http.StatusInternalServerError)
			return
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"message": "User roles updated successfully"})
}

func (h *RolesHandler) UpdateUserBranchAccess(w http.ResponseWriter, r *http.Request) {
	userIDStr := chi.URLParam(r, "id")
	userID, _ := strconv.Atoi(userIDStr)

	var req struct {
		BranchIDs      []int `json:"branch_ids"`
		HasAllBranches bool  `json:"has_all_branches"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	// Check if user belongs to HQ branch (branch_code = 'HQ')
	var userBranchCode string
	err := h.DB.QueryRow(`
		SELECT COALESCE(b.branch_code, '') 
		FROM users u 
		LEFT JOIN branches b ON u.branch_id = b.id 
		WHERE u.id = ?
	`, userID).Scan(&userBranchCode)
	if err != nil {
		http.Error(w, "failed to fetch user branch", http.StatusInternalServerError)
		return
	}

	// Clear existing branch access entries
	_, _ = h.DB.Exec("DELETE FROM user_branch_access WHERE user_id = ?", userID)

	// If has_all_branches is true OR user is HQ, don't insert specific branches
	// (empty table = all branches for HQ/System Admin/Director)
	if req.HasAllBranches || userBranchCode == "HQ" {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"message":          "User has access to all branches",
			"has_all_branches": true,
		})
		return
	}

	// Insert specific branch IDs for Zonal users
	if len(req.BranchIDs) > 0 {
		stmt, err := h.DB.Prepare("INSERT INTO user_branch_access (user_id, branch_id) VALUES (?, ?)")
		if err != nil {
			http.Error(w, "failed to prepare insert", http.StatusInternalServerError)
			return
		}
		defer stmt.Close()

		for _, branchID := range req.BranchIDs {
			if _, err := stmt.Exec(userID, branchID); err != nil {
				log.Printf("Failed to insert branch access for user %d, branch %d: %v", userID, branchID, err)
				// Continue with other branches
			}
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"message":          "Branch access updated successfully",
		"branch_ids":       req.BranchIDs,
		"has_all_branches": false,
	})
}
