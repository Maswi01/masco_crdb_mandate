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
	return crdbConfig{
		PartnerID:    os.Getenv("CRDB_PARTNER_ID"),
		HashingSalt:  os.Getenv("CRDB_HASHING_SALT"),
		SimbankingEP: os.Getenv("SIMBANKING_EP"),
		AuthToken:    os.Getenv("CRDB_AUTH_TOKEN"),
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
