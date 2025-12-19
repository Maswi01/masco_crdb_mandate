package handlers

import (
	"crypto/sha256"
	"database/sql"
	"fmt"
	"os"
	"sync"
	"time"
)

/* -------------------- CRDB CONFIG STUB -------------------- */

type crdbConfig struct {
	PartnerID    string
	HashingSalt  string
	SimbankingEP string
	AuthToken    string
}

func loadCRDBConfig(db *sql.DB) crdbConfig {
	       // Try to load from DB settings table first
	       settings := map[string]string{}
	       rows, err := db.Query("SELECT setting_key, setting_value FROM settings WHERE setting_key IN (?, ?, ?)",
		       "CRDB_PARTNER_ID", "CRDB_HASHING_SALT", "SIMBANKING_EP")
	       if err == nil {
		       defer rows.Close()
		       for rows.Next() {
			       var k, v string
			       if err := rows.Scan(&k, &v); err == nil {
				       settings[k] = v
			       }
		       }
	       }
		       return crdbConfig{
			       PartnerID:    firstNonEmpty(settings["CRDB_PARTNER_ID"], os.Getenv("CRDB_PARTNER_ID")),
			       HashingSalt:  firstNonEmpty(settings["CRDB_HASHING_SALT"], os.Getenv("CRDB_HASHING_SALT")),
			       SimbankingEP: firstNonEmpty(settings["SIMBANKING_EP"], os.Getenv("SIMBANKING_EP")),
			       AuthToken:    os.Getenv("CRDB_AUTH_TOKEN"),
		       }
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
}

func generateChecksum(requestID, debitAccount, partnerID, hashingSalt string) string {
	data := requestID + debitAccount + partnerID + hashingSalt
	return fmt.Sprintf("%x", sha256.Sum256([]byte(data)))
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
