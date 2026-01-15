package handlers

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"

	"github.com/golang-jwt/jwt/v5"
)

type contextKey string

const (
	UserIDKey          contextKey = "userID"
	UserPermissionsKey contextKey = "userPermissions"
)

// AuthMiddleware handles authentication and authorization
type AuthMiddleware struct {
	DB             *sql.DB
	JWTSecret      []byte
	SessionManager *SessionManager
}

// RequireAuth validates JWT and loads user permissions into context
func (am *AuthMiddleware) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Extract token from Authorization header
		authHeader := r.Header.Get("Authorization")
		if authHeader == "" {
			http.Error(w, "Missing authorization header", http.StatusUnauthorized)
			return
		}

		tokenString := strings.TrimPrefix(authHeader, "Bearer ")
		if tokenString == authHeader {
			http.Error(w, "Invalid authorization header format", http.StatusUnauthorized)
			return
		}

		// Parse and validate JWT
		token, err := jwt.Parse(tokenString, func(token *jwt.Token) (interface{}, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
			}
			return am.JWTSecret, nil
		})

		if err != nil || !token.Valid {
			http.Error(w, "Invalid token", http.StatusUnauthorized)
			return
		}

		// Extract user ID from claims
		claims, ok := token.Claims.(jwt.MapClaims)
		if !ok {
			http.Error(w, "Invalid token claims", http.StatusUnauthorized)
			return
		}

		userIDFloat, ok := claims["user_id"].(float64)
		if !ok {
			http.Error(w, "Invalid user_id in token", http.StatusUnauthorized)
			return
		}
		userID := int(userIDFloat)

		// Validate session in database (check if not revoked, expired)
		if am.SessionManager != nil {
			validUserID, valid := am.SessionManager.ValidateSession(tokenString)
			if !valid || validUserID != userID {
				http.Error(w, "Session expired or revoked", http.StatusUnauthorized)
				return
			}
		}

		// Load user permissions from database
		query := `
SELECT DISTINCT CONCAT(p.resource, '.', p.action) as permission_code
FROM permissions p
INNER JOIN role_permissions rp ON p.id = rp.permission_id
INNER JOIN user_roles ur ON rp.role_id = ur.role_id
WHERE ur.user_id = ?
ORDER BY permission_code
`
		rows, err := am.DB.Query(query, userID)
		if err != nil {
			http.Error(w, "Failed to load permissions", http.StatusInternalServerError)
			return
		}
		defer rows.Close()

		var permissions []string
		for rows.Next() {
			var permission string
			if err := rows.Scan(&permission); err != nil {
				http.Error(w, "Failed to scan permissions", http.StatusInternalServerError)
				return
			}
			permissions = append(permissions, permission)
		}

		// Store user ID and permissions in context
		ctx := context.WithValue(r.Context(), UserIDKey, userID)
		ctx = context.WithValue(ctx, UserPermissionsKey, permissions)

		// Call next handler with updated context
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// RequirePermission checks if user has a specific permission
func RequirePermission(permission string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			permissions, ok := r.Context().Value(UserPermissionsKey).([]string)
			if !ok {
				http.Error(w, "Unauthorized", http.StatusForbidden)
				return
			}

			hasPermission := false
			for _, p := range permissions {
				if p == permission {
					hasPermission = true
					break
				}
			}

			if !hasPermission {
				http.Error(w, fmt.Sprintf("Missing required permission: %s", permission), http.StatusForbidden)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// RequireAnyPermission checks if user has any of the specified permissions
func RequireAnyPermission(permissions ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			userPermissions, ok := r.Context().Value(UserPermissionsKey).([]string)
			if !ok {
				http.Error(w, "Unauthorized", http.StatusForbidden)
				return
			}

			hasPermission := false
			for _, requiredPerm := range permissions {
				for _, userPerm := range userPermissions {
					if userPerm == requiredPerm {
						hasPermission = true
						break
					}
				}
				if hasPermission {
					break
				}
			}

			if !hasPermission {
				http.Error(w, fmt.Sprintf("Missing any of required permissions: %v", permissions), http.StatusForbidden)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}
