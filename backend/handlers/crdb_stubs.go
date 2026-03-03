package handlers

import (
	"database/sql"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

/* -------------------- CRDB CONFIG STUB -------------------- */

type crdbConfig struct {
	PartnerID             string
	HashingSalt           string
	SimbankingEP          string
	AuthToken             string
	TimeoutSeconds        int
	AccountBasicDetailsEP string
}

func loadCRDBConfig(db *sql.DB) crdbConfig {
	// Try to load from DB settings table first
	settings := map[string]string{}
	rows, err := db.Query("SELECT setting_key, setting_value FROM settings WHERE setting_key IN (?, ?, ?, ?)",
		"CRDB_PARTNER_ID", "CRDB_HASHING_SALT", "SIMBANKING_EP", "CRDB_ACCOUNT_DETAILS_EP")
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var k, v string
			if err := rows.Scan(&k, &v); err == nil {
				settings[k] = v
			}
		}
	}

	// Determine timeout seconds (ENV overrides; default 120s)
	crdbTimeoutSec := 120
	if v := os.Getenv("CRDB_HTTP_TIMEOUT_SECONDS"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			crdbTimeoutSec = n
		}
	}

	return crdbConfig{
		PartnerID:             normalizeCRDBValue(firstNonEmpty(settings["CRDB_PARTNER_ID"], os.Getenv("CRDB_PARTNER_ID"))),
		HashingSalt:           normalizeCRDBValue(firstNonEmpty(settings["CRDB_HASHING_SALT"], os.Getenv("CRDB_HASHING_SALT"))),
		SimbankingEP:          normalizeCRDBValue(firstNonEmpty(settings["SIMBANKING_EP"], os.Getenv("SIMBANKING_EP"))),
		AuthToken:             os.Getenv("CRDB_AUTH_TOKEN"),
		TimeoutSeconds:        crdbTimeoutSec,
		AccountBasicDetailsEP: normalizeCRDBValue(firstNonEmpty(settings["CRDB_ACCOUNT_DETAILS_EP"], os.Getenv("CRDB_ACCOUNT_DETAILS_EP"))),
	}
}

func normalizeCRDBValue(v string) string {
	return strings.TrimSpace(v)
}

// firstNonEmpty returns the first non-empty string from the arguments
func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

/* -------------------- CRDB CALL LOGGING -------------------- */

type crdbCallLog struct {
	Time        time.Time `json:"time"`
	URL         string    `json:"url"`
	Checksum    string    `json:"checksum"`
	RequestBody string    `json:"request_body"`
	Curl        string    `json:"curl"`
	HTTPStatus  int       `json:"http_status"`
	CRDBCode    int       `json:"crdb_code"`
	CRDBMessage string    `json:"crdb_message"`
	RawResponse string    `json:"raw_response"`
}

var (
	crdbCallLogs   []crdbCallLog
	crdbCallLogsMu sync.Mutex
)

const maxCrdbCallLogs = 50

func appendCrdbCallLog(logEntry crdbCallLog) {
	crdbCallLogsMu.Lock()
	defer crdbCallLogsMu.Unlock()

	crdbCallLogs = append([]crdbCallLog{logEntry}, crdbCallLogs...)
	if len(crdbCallLogs) > maxCrdbCallLogs {
		crdbCallLogs = crdbCallLogs[:maxCrdbCallLogs]
	}
}
