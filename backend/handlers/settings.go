package handlers

import (
	"database/sql"
	"encoding/json"
	"masco_crdb_backend/models"
	"net/http"
)

type SettingsHandler struct {
	DB          *sql.DB
	AuditLogger *AuditLogger
}

// ListSettings returns all stored settings.
func (h *SettingsHandler) ListSettings(w http.ResponseWriter, r *http.Request) {
	const q = `SELECT setting_key, setting_value FROM settings` // table name: settings(setting_key, setting_value)
	rows, err := h.DB.Query(q)
	if err != nil {
		http.Error(w, "failed to query settings", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var result []models.Setting
	for rows.Next() {
		var s models.Setting
		if err := rows.Scan(&s.Key, &s.Value); err != nil {
			http.Error(w, "failed to scan setting", http.StatusInternalServerError)
			return
		}
		result = append(result, s)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(result)
}

// UpdateSettings upserts one or more settings from JSON body.
func (h *SettingsHandler) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	var incoming []models.Setting
	if err := json.NewDecoder(r.Body).Decode(&incoming); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if len(incoming) == 0 {
		http.Error(w, "no settings provided", http.StatusBadRequest)
		return
	}

	tx, err := h.DB.Begin()
	if err != nil {
		http.Error(w, "failed to begin tx", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	const upsert = `
		INSERT INTO settings (setting_key, setting_value)
		VALUES (?, ?)
		ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);
	`

	for _, s := range incoming {
		if s.Key == "" {
			continue
		}
		if _, err := tx.Exec(upsert, s.Key, s.Value); err != nil {
			http.Error(w, "failed to save settings", http.StatusInternalServerError)
			return
		}
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "failed to commit settings", http.StatusInternalServerError)
		return
	}

	if h.AuditLogger != nil {
		_ = h.AuditLogger.LogActionJSON(0, "UPDATE_SETTINGS", "settings", 0, nil, incoming, GetIPAddress(r))
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": true})
}
