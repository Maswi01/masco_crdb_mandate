package handlers

import (
	"bytes"
	"io"
	"masco_crdb_backend/models"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"sync"
	"time"

	"github.com/google/uuid"
)

type MandatesHandler struct {
	DB *sql.DB

	// liquidationPending tracks mandates that already have a liquidation
	// request in-flight. This is kept in-memory so that repeated requests
	// from the UI can be detected and a friendly "already sent, wait for
	// approval" message can be returned without changing the DB schema.
	liquidationPending map[int]time.Time
	liquidationMu      sync.Mutex
}

// crdbCallLog holds a recent outbound CRDB direct-debit request in a
// form that can be surfaced to the admin UI (including a ready-to-run
// curl example).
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

// RecentCrdbCalls returns a small window of recent outbound CRDB
// direct-debit calls (as curl examples) for display in the admin UI.
// Newest entries are returned first.
func (h *MandatesHandler) RecentCrdbCalls(w http.ResponseWriter, r *http.Request) {
	crdbCallLogsMu.Lock()
	logsCopy := make([]crdbCallLog, len(crdbCallLogs))
	copy(logsCopy, crdbCallLogs)
	crdbCallLogsMu.Unlock()

	// reverse so newest entries come first
	for i, j := 0, len(logsCopy)-1; i < j; i, j = i+1, j-1 {
		logsCopy[i], logsCopy[j] = logsCopy[j], logsCopy[i]
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(logsCopy)
}

// crdbConfig holds runtime configuration for CRDB/SIMBANKING integration.
type crdbConfig struct {
	PartnerID    string
	HashingSalt  string
	SimbankingEP string
	AuthToken    string
}

func loadCRDBConfig(db *sql.DB) crdbConfig {
	// We read directly from env here to keep the handler package decoupled
	// from the main Config type; values are also set with sane defaults in config.go.
	getEnv := func(key, fallback string) string {
		if v := os.Getenv(key); v != "" {
			return v
		}
		return fallback
	}

	cfg := crdbConfig{
		PartnerID:    getEnv("CRDB_PARTNER_ID", "fcc19daa-68c9-482e-86cd-a5f1d64cb8d2"),
		HashingSalt:  getEnv("CRDB_HASHING_SALT", "kdaz9/m4nSLNUGoFLc5SPSKG/n63wMBTo9Ws3kvbXELm/D0gbAhJpeyQfvhp+Kv7i78TFg6BvOV+64LYax2JSCJcO5ySF1bLSraJUvYbgmUIMKIzP4TBIJQxzPULIHAylLbLMA=="),
		SimbankingEP: getEnv("SIMBANKING_EP", "https://prep-esb-wso2is.crdbbank.com.tz/simbanking/api/v1.0/direct-debit/mandate"),
		AuthToken:    getEnv("CRDB_AUTH_TOKEN", "eyJ4NXQiOiJPVEZoWmpnNE9XVXhNalJtTXpobFlXTXdNV0UzWlRBNFpXRXlZakUxTnprd09EY3hObUUyWWpsbU4yRmhaakZsTWpnNFpXRTNPV1kxTkdZNVltVTJOUSIsImtpZCI6Ik9URmhaamc0T1dVeE1qUm1NemhsWVdNd01XRTNaVEE0WldFeVlqRTFOemt3T0RjeE5tRTJZamxtTjJGaFpqRmxNamc0WldFM09XWTFOR1k1WW1VMk5RX1JTMjU2IiwiYWxnIjoiUlMyNTYifQ.eyJzdWIiOiJjb21tb25fYXBwX3VzZXIiLCJhdXQiOiJBUFBMSUNBVElPTiIsImF1ZCI6IkNiaWUxSzlXVXdXNGNERUxZTzZwdmYyRkFPWWEiLCJiaW5kaW5nX3R5cGUiOiJyZXF1ZXN0IiwibmJmIjoxNzY0ODQ3NTMyLCJhenAiOiJDYmllMUs5V1V3VzRjREVMWU82cHZmMkZBT1lhIiwic2NvcGUiOiJFVDQ3MzEzMzMxNjMyMDMgY29tbW9uIiwiaXNzIjoiaHR0cHM6XC9cL3ByZXAtZXNiLXdzbzJpcy5jcmRiYmFuay5jby50elwvb2F1dGgyXC90b2tlbiIsImV4cCI6MTc2NDg1MTEzMiwiaWF0IjoxNzY0ODQ3NTMyLCJiaW5kaW5nX3JlZiI6Ijg3NDY5Y2NhMmI0YWQ3YWMxZTdmMjFhNGFmOTM5ZjVjIiwianRpIjoiZTMwM2ZlMzQtMjYzYS00N2NjLWE3NjItMmU5MTMxNjA0NDBjIn0.nsnkF7-UTdCLwH-_SzgloZFllUaPwUkU9JP9WdmT8viTg_5ngDugsGIzStmzMXLdp6HolCpG71dU8vKCW2TjgS7MxgOK4214BZzYI8WgNWLT4Z19fHo5rfUjDjZsIZYyT1iqVOGHE7gMKJNPR-89e8xVHKmxuUEml39P0q_cfHG4E5CHYNch5qSIkY6oQHZdOg8IkogbrbrlGP5caoBpJJXIR3EAIp_kVu9eEsoaZ0Zpm2D7-HNGdyWCOSiHBwLLGOliBFc_UUfbzQlHKQUxbUuDwtyvHAZaE7cj2G8DquZ370pQvqVbi5dmW5oguT5C3mDHNVfBO-Tk38q7UyTMzw"),
	}

	// If a DB handle is available, allow Developer Settings to override
	// the environment/default values. This lets admins change CRDB
	// integration at runtime from the System Panel while keeping env vars
	// as a safe fallback.
	if db != nil {
		const q = `SELECT setting_value FROM settings WHERE setting_key = ?`

		lookup := func(key string) (string, bool) {
			var v string
			if err := db.QueryRow(q, key).Scan(&v); err != nil {
				if err != sql.ErrNoRows {
					log.Printf("loadCRDBConfig: failed to read setting %s: %v", key, err)
				}
				return "", false
			}
			if v == "" {
				return "", false
			}
			return v, true
		}

		if v, ok := lookup("crdb_partner_id"); ok {
			cfg.PartnerID = v
		}
		if v, ok := lookup("crdb_hashing_salt"); ok {
			cfg.HashingSalt = v
		}
		if v, ok := lookup("simbanking_ep"); ok {
			cfg.SimbankingEP = v
		}
	}

	return cfg
}

// maskToken partially hides a token for safe logging (keeps start/end)
func maskToken(t string) string {
	if t == "" {
		return ""
	}
	if len(t) <= 16 {
		return "****"
	}
	return t[:8] + "..." + t[len(t)-8:]
}

// generateChecksum implements the CRDB spec:
// checksum = sha256(RequestId + last4(DebitAccount) + PartnerId + HASHING_SALT)
func generateChecksum(requestID, debitAccount, partnerID, hashingSalt string) string {
	acct := debitAccount
	if len(acct) > 4 {
		acct = acct[len(acct)-4:]
	}
	payload := requestID + acct + partnerID + hashingSalt

	sum := sha256.Sum256([]byte(payload))
	return fmt.Sprintf("%x", sum[:])
}

// appendCrdbCallLog safely appends a CRDB call log entry to an
// in-memory ring buffer, keeping only the most recent maxCrdbCallLogs
// entries. This is intended for short-term troubleshooting via the UI
// and is not a replacement for centralized logging.
func appendCrdbCallLog(entry crdbCallLog) {
	crdbCallLogsMu.Lock()
	defer crdbCallLogsMu.Unlock()

	crdbCallLogs = append(crdbCallLogs, entry)
	if len(crdbCallLogs) > maxCrdbCallLogs {
		crdbCallLogs = crdbCallLogs[len(crdbCallLogs)-maxCrdbCallLogs:]
	}
}

// convertDDMMYYYYToISO converts a date from "DD-MM-YYYY" to "YYYY-MM-DD".
// If the input doesn't match the expected format, it is returned unchanged.
func convertDDMMYYYYToISO(s string) string {
	if len(s) != 10 {
		return s
	}
	// expected "DD-MM-YYYY"
	dd := s[0:2]
	mm := s[3:5]
	yyyy := s[6:10]
	if s[2] != '-' || s[5] != '-' {
		return s
	}
	return fmt.Sprintf("%s-%s-%s", yyyy, mm, dd)
}

func (h *MandatesHandler) ListMandates(w http.ResponseWriter, r *http.Request) {
	const q = `
		SELECT m.id, m.customer_id,
		       CONCAT(c.first_name, ' ', COALESCE(c.middle_name, ''), ' ', c.surname) AS customer_name,
		       c.check_number,
		       b.branch_name,
		       m.total_amount, m.installment_amount,
		       m.start_date, m.end_date,
		       m.frequency, m.frequency_type,
		       m.status,
		       m.created_at
		FROM mandates m
		JOIN customers c ON m.customer_id = c.id
		JOIN branches b ON c.branch_id = b.id;
	`

	rows, err := h.DB.Query(q)
	if err != nil {
		http.Error(w, "failed to query mandates", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var mandates []models.Mandate
	for rows.Next() {
		var m models.Mandate
		if err := rows.Scan(
			&m.ID,
			&m.CustomerID,
			&m.CustomerName,
			&m.CheckNumber,
			&m.BranchName,
			&m.TotalAmount,
			&m.InstallmentAmount,
			&m.StartDate,
			&m.EndDate,
			&m.Frequency,
			&m.FrequencyType,
			&m.Status,
			&m.CreatedAt,
		); err != nil {
			http.Error(w, "failed to scan row", http.StatusInternalServerError)
			return
		}

		// Derive a "Fully Paid" view for the main app based on
		// successful payments, in case the callback-based status
		// update failed for any reason. This affects only what the
		// frontend sees; the underlying DB status remains the source
		// of truth for constraints (e.g. max 2 active mandates).
		var totalPaid float64
		const sumQ = `
			SELECT COALESCE(SUM(amount), 0)
			FROM payments
			WHERE mandate_id = ?
			  AND status = 'Successful';
		`
		if err := h.DB.QueryRow(sumQ, m.ID).Scan(&totalPaid); err == nil {
			if totalPaid >= m.TotalAmount && m.Status != "Cancelled" {
				m.Status = "Fully Paid"
			}
		} else {
			log.Printf("ListMandates: failed to sum payments for mandate %d: %v", m.ID, err)
		}

		mandates = append(mandates, m)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(mandates)
}

type CreateMandateRequest struct {
	CustomerID        int     `json:"customer_id"`
	TotalAmount       float64 `json:"total_amount"`
	InstallmentAmount float64 `json:"installment_amount"`
	StartDate         string  `json:"start_date"`
	EndDate           string  `json:"end_date"`
	Frequency         int     `json:"frequency"`
	FrequencyType     string  `json:"frequency_type"`
	BillDetails       string  `json:"bill_details"`
	PhoneNumber       string  `json:"phone_number"`
	DebitAccount      string  `json:"debit_account"`
}

// CRDB callback payloads
type CrdbCallbackPayload struct {
	CallbackType string          `json:"callbackType"`
	RequestId    string          `json:"requestId"`
	Status       string          `json:"status"`
	Data         json.RawMessage `json:"data"`
}

type CrdbRequestStatusData struct {
	Reference int    `json:"reference"`
	Status    string `json:"status"`
}

type CrdbPaymentSuccessData struct {
	Reference           int     `json:"reference"`
	PhoneNumber         string  `json:"phoneNumber"`
	AccountNumber       string  `json:"accountNumber"`
	Amount              float64 `json:"amount"`
	TransferResponse    string  `json:"transferResponse"`
	TransactionRef      string  `json:"transactionReference"`
	CollectionDate      string  `json:"collectionDate"`
	TransactionDateTime string  `json:"transactionDateTime"`
}

type CrdbPaymentFailureData struct {
	Reference        int    `json:"reference"`
	TransferResponse string `json:"transferResponse"`
	CollectionDate   string `json:"collectionDate"`
	Remarks          string `json:"remarks,omitempty"`
}

func (h *MandatesHandler) CreateMandate(w http.ResponseWriter, r *http.Request) {

		       // Get OAuth2 token for CRDB
		       tokenManager := NewTokenManager()
		       accessToken, err := tokenManager.GetToken()
		       if err != nil {
			       log.Printf("CreateMandate: failed to get CRDB access token: %v", err)
			       http.Error(w, "failed to get CRDB access token", http.StatusInternalServerError)
			       return
		       }
		       // Debug: log incoming request details for troubleshooting
		       log.Printf("[DEBUG] /api/mandates called from %s", r.RemoteAddr)
		       log.Printf("[DEBUG] Request headers: %v", r.Header)
		       var debugBodyCopy bytes.Buffer
		       tee := io.TeeReader(r.Body, &debugBodyCopy)
		       decoder := json.NewDecoder(tee)
		       var req CreateMandateRequest
		       if err := decoder.Decode(&req); err != nil {
			       log.Printf("[DEBUG] Failed to decode request body: %v", err)
			       http.Error(w, "invalid request body", http.StatusBadRequest)
			       return
		       }
		       log.Printf("[DEBUG] Request body: %s", debugBodyCopy.String())
		       // Reset r.Body for downstream use
		       r.Body = io.NopCloser(bytes.NewReader(debugBodyCopy.Bytes()))

		       // Validate required fields
		       if req.CustomerID == 0 || req.TotalAmount <= 0 || req.InstallmentAmount <= 0 || req.StartDate == "" || req.EndDate == "" || req.Frequency <= 0 || req.FrequencyType == "" || req.PhoneNumber == "" || req.DebitAccount == "" {
			       log.Printf("CreateMandate: missing required fields: %+v", req)
			       http.Error(w, "missing required fields", http.StatusBadRequest)
			       return
		       }

		       // Enforce a maximum of 2 active mandates per customer.
		       const activeCountQ = `
			       SELECT COUNT(*)
			       FROM mandates m
			       WHERE m.customer_id = ?
				 AND m.status IN ('Waiting Approval', 'Active')
				 AND (
				   SELECT COALESCE(SUM(p.amount), 0)
				   FROM payments p
				   WHERE p.mandate_id = m.id
				     AND p.status = 'Successful'
				 ) < m.total_amount;
		       `
		       var activeCount int
		       if err := h.DB.QueryRow(activeCountQ, req.CustomerID).Scan(&activeCount); err != nil {
			       log.Printf("CreateMandate: failed to count active mandates: %v", err)
			       http.Error(w, "failed to validate mandate limit", http.StatusInternalServerError)
			       return
		       }
		       if activeCount >= 2 {
			       log.Printf("CreateMandate: customer %d already has %d active mandates", req.CustomerID, activeCount)
			       http.Error(w, "customer already has maximum number of active mandates", http.StatusBadRequest)
			       return
		       }

		       // Generate RequestId for CRDB
		       requestID := uuid.New().String()
		       cfg := loadCRDBConfig(h.DB)
		       checksum := generateChecksum(requestID, req.DebitAccount, cfg.PartnerID, cfg.HashingSalt)

		       // Build CRDB/SIMBANKING payload
		       type simbankingRequest struct {
			       Checksum          string `json:"Checksum"`
			       PartnerId         string `json:"PartnerId"`
			       PhoneNumber       string `json:"PhoneNumber"`
			       DebitAccount      string `json:"DebitAccount"`
			       TotalAmount       string `json:"TotalAmount"`
			       InstallmentAmount string `json:"InstallmentAmount"`
			       StartDate         string `json:"StartDate"`
			       EndDate           string `json:"EndDate"`
			       FrequencyType     string `json:"FrequencyType"`
			       Frequency         string `json:"Frequency"`
			       BillDetails       string `json:"BillDetails"`
		       }
		       body := simbankingRequest{
			       Checksum:          checksum,
			       PartnerId:         cfg.PartnerID,
			       PhoneNumber:       req.PhoneNumber,
			       DebitAccount:      req.DebitAccount,
			       TotalAmount:       fmt.Sprintf("%.2f", req.TotalAmount),
			       InstallmentAmount: fmt.Sprintf("%.2f", req.InstallmentAmount),
			       StartDate:         req.StartDate,
			       EndDate:           req.EndDate,
			       FrequencyType:     req.FrequencyType,
			       Frequency:         fmt.Sprintf("%d", req.Frequency),
			       BillDetails:       req.BillDetails,
		       }
		       buf, err := json.Marshal(body)
		       if err != nil {
			       http.Error(w, "failed to build CRDB payload", http.StatusInternalServerError)
			       return
		       }
		       url := cfg.SimbankingEP

		       curlExample := fmt.Sprintf(
			       "curl -X POST '%s' -H 'Content-Type: application/json' -H 'Accept: application/json' -H 'AppId: INTERNET' -H 'AppVersion: 3.0.0' -H 'Channel: IB' -H 'RequestId: %s' -H 'Authorization: Bearer <ACCESS_TOKEN>' -d '%s'",
			       url, requestID, string(buf),
		       )
		       log.Printf("CreateMandate: CURL example: %s", curlExample)
		       logEntry := crdbCallLog{
			       Time:        time.Now(),
			       URL:         url,
			       Checksum:    checksum,
			       RequestBody: string(buf),
			       Curl:        curlExample,
		       }

		       var resp *http.Response
		       var reqErr error
		       client := &http.Client{Timeout: 30 * time.Second}
		       for attempt := 0; attempt < 2; attempt++ {
			       httpReq, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(buf))
			       if err != nil {
				       log.Printf("CreateMandate: failed to build CRDB request: %v", err)
				       http.Error(w, "failed to build CRDB request", http.StatusInternalServerError)
				       return
			       }
			       httpReq.Header.Set("Content-Type", "application/json")
			       httpReq.Header.Set("Accept", "application/json")
			       httpReq.Header.Set("Authorization", "Bearer "+accessToken)
			       httpReq.Header.Set("AppId", "INTERNET")
			       httpReq.Header.Set("AppVersion", "3.0.0")
			       httpReq.Header.Set("Channel", "IB")
			       httpReq.Header.Set("RequestId", requestID)

			       resp, reqErr = client.Do(httpReq)
			       if reqErr != nil {
				       log.Printf("CreateMandate: CRDB call failed: %v", reqErr)
				       logEntry.HTTPStatus = 0
				       logEntry.CRDBCode = 0
				       logEntry.CRDBMessage = reqErr.Error()
				       appendCrdbCallLog(logEntry)
				       http.Error(w, "failed to submit mandate to CRDB", http.StatusBadGateway)
				       return
			       }

			       if resp.StatusCode != 401 {
				       break // Success or other error, do not retry
			       }
			       // 401 Unauthorized: invalidate token and retry once
			       log.Printf("CreateMandate: received 401 from CRDB, invalidating token and retrying...")
			       resp.Body.Close()
			       tokenManager.Invalidate()
			       accessToken, err = tokenManager.GetToken()
			       if err != nil {
				       log.Printf("CreateMandate: failed to refresh CRDB access token: %v", err)
				       http.Error(w, "failed to refresh CRDB access token", http.StatusInternalServerError)
				       return
			       }
		       }
		       defer resp.Body.Close()

	if req.CustomerID == 0 || req.TotalAmount <= 0 || req.InstallmentAmount <= 0 || req.StartDate == "" || req.EndDate == "" || req.Frequency <= 0 || req.FrequencyType == "" || req.PhoneNumber == "" || req.DebitAccount == "" {
		log.Printf("CreateMandate: missing required fields: %+v", req)
		http.Error(w, "missing required fields", http.StatusBadRequest)
		return
	}

	// Enforce a maximum of 2 active mandates per customer.
	// Active for limit purposes = mandates still in "Waiting Approval" or "Active"
	// status *and* not yet Fully Paid by successful payments. This ensures mandates
	// that are logically fully paid (even if their status failed to persist) no
	// longer block new mandates for the same customer.
	const activeCountQ = `
			SELECT COUNT(*)
			FROM mandates m
			WHERE m.customer_id = ?
			  AND m.status IN ('Waiting Approval', 'Active')
			  AND (
			    SELECT COALESCE(SUM(p.amount), 0)
			    FROM payments p
			    WHERE p.mandate_id = m.id
			      AND p.status = 'Successful'
			  ) < m.total_amount;
		`
	var activeCount int
	if err := h.DB.QueryRow(activeCountQ, req.CustomerID).Scan(&activeCount); err != nil {
		log.Printf("CreateMandate: failed to count active mandates: %v", err)
		http.Error(w, "failed to validate mandate limit", http.StatusInternalServerError)
		return
	}
	if activeCount >= 2 {
		log.Printf("CreateMandate: customer %d already has %d active mandates", req.CustomerID, activeCount)
		http.Error(w, "customer already has maximum number of active mandates", http.StatusBadRequest)
		return
	}

	// Generate RequestId for CRDB
	requestID := uuid.New().String()
	cfg := loadCRDBConfig(h.DB)
	checksum := generateChecksum(requestID, req.DebitAccount, cfg.PartnerID, cfg.HashingSalt)

	// For now we don't have the authenticated user id in this handler,
	// so we use a fixed system user id = 1 to satisfy the FK on created_by.
	const systemUserID = 1

	// We only persist mandates that were successfully accepted by CRDB.
	// For all CRDB/network failures, no mandate row is created.
	const insertQ = `
		INSERT INTO mandates (
			customer_id, total_amount, installment_amount,
			start_date, end_date, frequency, frequency_type,
			status, bill_details, created_by, created_at, request_id
		) VALUES (?, ?, ?, ?, ?, ?, ?, 'Waiting Approval', ?, ?, ?, ?);
	`

	// Build CRDB/SIMBANKING payload to match the working curl (PascalCase fields)
	type simbankingRequest struct {
		Checksum          string `json:"Checksum"`
		PartnerId         string `json:"PartnerId"`
		PhoneNumber       string `json:"PhoneNumber"`
		DebitAccount      string `json:"DebitAccount"`
		TotalAmount       string `json:"TotalAmount"`
		InstallmentAmount string `json:"InstallmentAmount"`
		StartDate         string `json:"StartDate"`
		EndDate           string `json:"EndDate"`
		FrequencyType     string `json:"FrequencyType"`
		Frequency         string `json:"Frequency"`
		BillDetails       string `json:"BillDetails"`
	}

	body := simbankingRequest{
		Checksum:          checksum,
		PartnerId:         cfg.PartnerID,
		PhoneNumber:       req.PhoneNumber,
		DebitAccount:      req.DebitAccount,
		TotalAmount:       fmt.Sprintf("%.2f", req.TotalAmount),
		InstallmentAmount: fmt.Sprintf("%.2f", req.InstallmentAmount),
		StartDate:         req.StartDate,
		EndDate:           req.EndDate,
		FrequencyType:     req.FrequencyType,
		Frequency:         fmt.Sprintf("%d", req.Frequency),
		BillDetails:       req.BillDetails,
	}

	buf, err := json.Marshal(body)
	if err != nil {
		http.Error(w, "failed to build CRDB payload", http.StatusInternalServerError)
		return
	}

	// Use full endpoint from configuration (pre-bbank mandate URL)
	url := cfg.SimbankingEP
	// Build a curl example for troubleshooting with CRDB team and surface it
	// via the admin UI as well as standard logs. Response details are filled
	// in after the HTTP call completes. Include Authorization header when
	// an auth token is configured so the example matches the actual request.
		httpReq.Header.Set("Authorization", "Bearer "+accessToken)

		       curlExample := fmt.Sprintf(
			       "curl -X POST '%s' -H 'Content-Type: application/json' -H 'Accept: application/json' -H 'AppId: INTERNET' -H 'AppVersion: 3.0.0' -H 'Channel: IB' -H 'RequestId: %s' -H 'Authorization: Bearer <ACCESS_TOKEN>' -d '%s'",
			       url, requestID, string(buf),
		       )
	log.Printf("CreateMandate: CURL example: %s", curlExample)
	if cfg.AuthToken != "" {
		log.Printf("CreateMandate: Authorization header present (masked)=%s", maskToken(cfg.AuthToken))
	} else {
		log.Printf("CreateMandate: Authorization header not present")
	}
	logEntry := crdbCallLog{
		Time:        time.Now(),
		URL:         url,
		Checksum:    checksum,
		RequestBody: string(buf),
		Curl:        curlExample,
	}

	httpReq, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(buf))
	if err != nil {
		log.Printf("CreateMandate: failed to build CRDB request: %v", err)
		http.Error(w, "failed to build CRDB request", http.StatusInternalServerError)
		return
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
		// Authorization header will be set dynamically by token manager
	// Match example curl headers as closely as possible; static values can be adjusted via config later if needed
	httpReq.Header.Set("AppId", "INTERNET")
	httpReq.Header.Set("AppVersion", "3.0.0")
	httpReq.Header.Set("Channel", "IB")
	httpReq.Header.Set("RequestId", requestID)

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		// CRDB network failure – do not persist the mandate; bubble error to caller.
		log.Printf("CreateMandate: CRDB call failed: %v", err)
		logEntry.HTTPStatus = 0
		logEntry.CRDBCode = 0
		logEntry.CRDBMessage = err.Error()
		appendCrdbCallLog(logEntry)
		http.Error(w, "failed to submit mandate to CRDB", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	var crdbResp struct {
		StatusCode int    `json:"statusCode"`
		Message    string `json:"message"`
		RequestId  string `json:"requestId"`
		Data       *struct {
			RequestId string `json:"requestId"`
			Reference int    `json:"reference"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&crdbResp); err != nil {
		log.Printf("CreateMandate: failed to parse CRDB response: %v", err)
		http.Error(w, "failed to parse CRDB response", http.StatusBadGateway)
		return
	}
	log.Printf("CreateMandate: CRDB response status=%d payload=%+v", resp.StatusCode, crdbResp)
	logEntry.HTTPStatus = resp.StatusCode
	logEntry.CRDBCode = crdbResp.StatusCode
	logEntry.CRDBMessage = crdbResp.Message
	if b, err := json.Marshal(crdbResp); err == nil {
		logEntry.RawResponse = string(b)
	}
	appendCrdbCallLog(logEntry)

	// Only treat as success when CRDB explicitly accepts the mandate.
	if !(resp.StatusCode == http.StatusOK && crdbResp.StatusCode == 200 && crdbResp.Data != nil) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error":        "CRDB mandate creation failed",
			"crdb_code":    crdbResp.StatusCode,
			"crdb_message": crdbResp.Message,
		})
		return
	}

	// CRDB accepted the mandate – now persist it locally as Waiting Approval.
	now := time.Now()
	dbStartDate := convertDDMMYYYYToISO(req.StartDate)
	dbEndDate := convertDDMMYYYYToISO(req.EndDate)

	res, err := h.DB.Exec(insertQ,
		req.CustomerID,
		req.TotalAmount,
		req.InstallmentAmount,
		dbStartDate,
		dbEndDate,
		req.Frequency,
		req.FrequencyType,
		req.BillDetails,
		systemUserID,
		now,
		requestID,
	)
	if err != nil {
		log.Printf("CreateMandate: DB insert failed after CRDB success: %v", err)
		http.Error(w, "failed to persist mandate after CRDB success", http.StatusInternalServerError)
		return
	}

	id, err := res.LastInsertId()
	if err != nil {
		http.Error(w, "failed to read inserted id", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"id":           id,
		"status":       "SUCCESS",
		"created_at":   now,
		"customer_id":  req.CustomerID,
		"request_id":   requestID,
		"crdb_message": crdbResp.Message,
		"crdb_ref": func() any {
			if crdbResp.Data != nil {
				return crdbResp.Data.Reference
			}
			return nil
		}(),
	})
}

type LiquidateMandateRequest struct {
	MandateID   int       `json:"mandate_id"`
	Time        time.Time `json:"time"`
	URL         string    `json:"url"`
	Checksum    string    `json:"checksum"`
	RequestBody string    `json:"request_body"`
	Curl        string    `json:"curl"`
	Reason      string    `json:"reason"`
	RequestedBy string    `json:"requested_by"`
}

func (h *MandatesHandler) LiquidateMandate(w http.ResponseWriter, r *http.Request) {
	var req LiquidateMandateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.MandateID == 0 {
		http.Error(w, "mandate_id is required", http.StatusBadRequest)
		return
	}

	// Only mandates that are currently Active can be liquidated.
	var currentStatus string
	const selectQ = `
		SELECT status
		FROM mandates
		WHERE id = ?;
	`
	if err := h.DB.QueryRow(selectQ, req.MandateID).Scan(&currentStatus); err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, "mandate not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to load mandate", http.StatusInternalServerError)
		return
	}
	if currentStatus != "Active" {
		http.Error(w, "only active mandates can be liquidated", http.StatusBadRequest)
		return
	}

	// Guard against duplicate liquidation requests while the mandate is
	// still Active. We keep a lightweight in-memory flag per mandate ID.
	h.liquidationMu.Lock()
	if h.liquidationPending == nil {
		h.liquidationPending = make(map[int]time.Time)
	}
	if _, exists := h.liquidationPending[req.MandateID]; exists {
		h.liquidationMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"ok":      false,
			"message": "liquidation request already sent; wait for bank/customer approval",
		})
		return
	}
	h.liquidationPending[req.MandateID] = time.Now()
	h.liquidationMu.Unlock()

	// We no longer change the local status here. Liquidation is a
	// customer-approval flow handled via CRDB REQUEST_STATUS callbacks:
	//   - Mandate stays Active until a CANCELLED callback arrives.
	//   - The simulator mini-system can send that callback for testing.
	//
	// When CRDB-side liquidation is fully wired, this handler will
	// initiate a zero-amount request to CRDB using the existing
	// request_id, and the final status change will still come from
	// CrdbCallback.

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":      true,
		"message": "liquidation request accepted; waiting for bank/customer approval",
	})
}

// CrdbCallback handles incoming callbacks from CRDB (or the simulator frontend)
// using the documented payload formats for REQUEST_STATUS and PAYMENT_STATUS.
func (h *MandatesHandler) CrdbCallback(w http.ResponseWriter, r *http.Request) {
	var payload CrdbCallbackPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		log.Printf("CrdbCallback: invalid payload: %v", err)
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	// Default JSON response; individual branches enrich this so any
	// simulator/frontend calling this endpoint can show a clear message.
	respBody := map[string]any{
		"ok":            true,
		"message":       "callback processed",
		"callback_type": payload.CallbackType,
		"request_id":    payload.RequestId,
	}

	switch payload.CallbackType {
	case "REQUEST_STATUS":
		var data CrdbRequestStatusData
		if err := json.Unmarshal(payload.Data, &data); err != nil {
			log.Printf("CrdbCallback: failed to decode REQUEST_STATUS data: %v", err)
			http.Error(w, "invalid data", http.StatusBadRequest)
			return
		}

		// Determine current mandate status to distinguish between
		// creation approval/rejection and liquidation approval/rejection.
		var (
			mandateID     int
			currentStatus string
		)
		const selectQ = `
			SELECT id, status
			FROM mandates
			WHERE request_id = ?;
		`
		if err := h.DB.QueryRow(selectQ, payload.RequestId).Scan(&mandateID, &currentStatus); err != nil {
			if err == sql.ErrNoRows {
				log.Printf("CrdbCallback: no mandate found for request_id=%s", payload.RequestId)
				respBody["ok"] = false
				respBody["message"] = "no matching mandate for callback"
				goto writeResponse
			}
			log.Printf("CrdbCallback: failed to load mandate status: %v", err)
			http.Error(w, "failed to load mandate", http.StatusInternalServerError)
			return
		}

		// Check whether there is a liquidation request in-flight for this
		// mandate. We only want to treat CANCELLED on an Active mandate as a
		// liquidation confirmation when the main app has initiated
		// liquidation via LiquidateMandate.
		pendingLiquidation := false
		h.liquidationMu.Lock()
		if h.liquidationPending != nil {
			_, pendingLiquidation = h.liquidationPending[mandateID]
		}
		h.liquidationMu.Unlock()

		var newStatus string
		switch data.Status {
		case "APPROVED":
			// Creation: APPROVED while Waiting Approval -> Active.
			// Liquidation: HTTP success just means request reached the customer;
			// final cancellation comes as a CANCELLED callback, not APPROVED.
			if currentStatus == "Waiting Approval" {
				newStatus = "Active"
			} else {
				newStatus = currentStatus
			}
		case "REJECTED":
			// Creation: REJECTED while Waiting Approval -> Rejected.
			// Liquidation: REJECTED while Active -> stays Active.
			switch currentStatus {
			case "Waiting Approval":
				newStatus = "Rejected"
			case "Active":
				newStatus = "Active"
			default:
				newStatus = currentStatus
			}
		case "CANCELLED":
			// Customer approved liquidation or CRDB forced cancellation.
			// If the mandate is already completed/fully paid, do not allow it to be
			// cancelled; keep it Completed.
			switch currentStatus {
			case "Completed", "Fully Paid":
				newStatus = currentStatus
			case "Active":
				// Treat CANCELLED on an Active mandate as a liquidation
				// confirmation only when a liquidation request was started
				// from the main app (recorded in liquidationPending). This
				// prevents the mini app from cancelling an active mandate out
				// of the blue.
				if pendingLiquidation {
					newStatus = "Cancelled"
				} else {
					newStatus = currentStatus
					respBody["ok"] = false
					respBody["message"] = "ignoring cancellation callback; no liquidation request in progress for this mandate"
				}
			default:
				// For Waiting Approval or other non-active states, allow the
				// bank to directly cancel the mandate.
				newStatus = "Cancelled"
			}
		default:
			newStatus = currentStatus
		}

		const updateStatusQ = `
			UPDATE mandates
			SET status = ?
			WHERE request_id = ?;
		`
		if _, err := h.DB.Exec(updateStatusQ, newStatus, payload.RequestId); err != nil {
			log.Printf("CrdbCallback: failed to update mandate status: %v", err)
			http.Error(w, "failed to update mandate", http.StatusInternalServerError)
			return
		}

		// If this callback corresponds to a liquidation flow, clear any
		// in-memory pending flag so the user can retry (for REJECTED) or
		// so we don't keep stale entries (for CANCELLED).
		if data.Status == "REJECTED" || data.Status == "CANCELLED" {
			h.liquidationMu.Lock()
			if h.liquidationPending != nil {
				delete(h.liquidationPending, mandateID)
			}
			h.liquidationMu.Unlock()
		}

		respBody["mandate_id"] = mandateID
		respBody["previous_status"] = currentStatus
		respBody["mandate_status"] = newStatus
		respBody["callback_status"] = data.Status
		respBody["message"] = fmt.Sprintf("mandate status updated from %s to %s via callback", currentStatus, newStatus)

	case "PAYMENT_STATUS":
		log.Printf("CrdbCallback: PAYMENT_STATUS callback status=%s raw=%s", payload.Status, string(payload.Data))

		// Resolve mandate and total_amount using request_id
		var mandateID int
		var totalAmount float64
		const mandateQ = `
			SELECT id, total_amount
			FROM mandates
			WHERE request_id = ?;
		`
		if err := h.DB.QueryRow(mandateQ, payload.RequestId).Scan(&mandateID, &totalAmount); err != nil {
			if err == sql.ErrNoRows {
				log.Printf("CrdbCallback: no mandate found for payment callback request_id=%s", payload.RequestId)
				respBody["ok"] = false
				respBody["message"] = "no matching mandate for payment callback"
				respBody["mandate_id"] = nil
				goto writeResponse
			}
			log.Printf("CrdbCallback: failed to load mandate for payment callback: %v", err)
			http.Error(w, "failed to load mandate for payment callback", http.StatusInternalServerError)
			return
		}

		switch payload.Status {
		case "SUCCESS":
			var dataSuccess CrdbPaymentSuccessData
			if err := json.Unmarshal(payload.Data, &dataSuccess); err != nil {
				log.Printf("CrdbCallback: failed to decode PAYMENT_STATUS success data: %v", err)
				break
			}

			// Parse collection date if possible, otherwise fall back to now
			paymentTime := time.Now()
			if dataSuccess.CollectionDate != "" {
				if t, err := time.Parse("2006-01-02", dataSuccess.CollectionDate); err == nil {
					paymentTime = t
				}
			}

			// Before recording, protect against overpayment so that the
			// cumulative successful payments never exceed the mandate's
			// total_amount.
			var alreadyPaid float64
			const currentSumQ = `
				SELECT COALESCE(SUM(amount), 0)
				FROM payments
				WHERE mandate_id = ?
				  AND status = 'Successful';
			`
			if err := h.DB.QueryRow(currentSumQ, mandateID).Scan(&alreadyPaid); err != nil {
				log.Printf("CrdbCallback: failed to sum existing payments before insert: %v", err)
				http.Error(w, "failed to validate payment", http.StatusInternalServerError)
				return
			}

			if alreadyPaid >= totalAmount {
				// Mandate is already fully paid from a business perspective;
				// do not record additional successful amount.
				log.Printf("CrdbCallback: ignoring overpayment callback for mandate_id=%d: alreadyPaid=%.2f total=%.2f", mandateID, alreadyPaid, totalAmount)
				respBody["mandate_id"] = mandateID
				respBody["payment_status"] = "Ignored"
				respBody["message"] = "payment ignored because mandate is already fully paid"
				goto writeResponse
			}

			remaining := totalAmount - alreadyPaid
			if remaining < 0 {
				remaining = 0
			}

			// Cap the recorded amount at the remaining balance to avoid
			// ever exceeding total_amount in our ledger, even if CRDB
			// sends a slightly higher amount.
			recordedAmount := dataSuccess.Amount
			if recordedAmount > remaining {
				recordedAmount = remaining
			}

			const insertPaymentQ = `
				INSERT INTO payments (
					mandate_id, amount, payment_date, status, processed_by, transaction_reference, created_at
				) VALUES (?, ?, ?, 'Successful', NULL, ?, NOW());
			`
			if _, err := h.DB.Exec(insertPaymentQ, mandateID, recordedAmount, paymentTime, dataSuccess.TransactionRef); err != nil {
				log.Printf("CrdbCallback: failed to insert successful payment: %v", err)
				http.Error(w, "failed to insert payment", http.StatusInternalServerError)
				return
			}

			// Recompute total successful paid amount (including this payment)
			// and mark mandate Completed in DB when reached.
			var totalPaid float64
			const sumQ = `
				SELECT COALESCE(SUM(amount), 0)
				FROM payments
				WHERE mandate_id = ?
				  AND status = 'Successful';
			`
			if err := h.DB.QueryRow(sumQ, mandateID).Scan(&totalPaid); err != nil {
				log.Printf("CrdbCallback: failed to sum payments: %v", err)
				http.Error(w, "failed to sum payments", http.StatusInternalServerError)
				return
			}

			if totalPaid >= totalAmount {
				// Persist a terminal "Completed" state in the DB. The
				// presentation layer may still expose this as "Fully Paid".
				const markPaidQ = `
					UPDATE mandates
					SET status = 'Completed'
					WHERE id = ?
					  AND status <> 'Cancelled';
				`
				if _, err := h.DB.Exec(markPaidQ, mandateID); err != nil {
					log.Printf("CrdbCallback: failed to mark mandate completed: %v", err)
				}
			}

			// Reload (or derive) current status so the response reflects
			// whether the mandate has just transitioned to Fully Paid.
			mandateStatus := ""
			if totalPaid >= totalAmount {
				// Even if the DB update fails for some reason, expose the
				// logically computed status in the callback response so
				// clients (including the mini app) can move the mandate out
				// of Active.
				mandateStatus = "Fully Paid"
			} else {
				const statusQ = `
					SELECT status
					FROM mandates
					WHERE id = ?;
				`
				if err := h.DB.QueryRow(statusQ, mandateID).Scan(&mandateStatus); err != nil {
					log.Printf("CrdbCallback: failed to reload mandate status after payment: %v", err)
					mandateStatus = ""
				}
			}

			remaining = totalAmount - totalPaid
			if remaining < 0 {
				remaining = 0
			}

			respBody["mandate_id"] = mandateID
			respBody["payment_status"] = "Successful"
			respBody["amount"] = dataSuccess.Amount
			respBody["total_paid"] = totalPaid
			respBody["total_amount"] = totalAmount
			if mandateStatus != "" {
				respBody["mandate_status"] = mandateStatus
			}
			respBody["remaining_balance"] = remaining
			respBody["message"] = "payment recorded successfully via callback"

		case "failed":
			var dataFail CrdbPaymentFailureData
			if err := json.Unmarshal(payload.Data, &dataFail); err != nil {
				log.Printf("CrdbCallback: failed to decode PAYMENT_STATUS failure data: %v", err)
				break
			}

			paymentTime := time.Now()
			if dataFail.CollectionDate != "" {
				if t, err := time.Parse("2006-01-02", dataFail.CollectionDate); err == nil {
					paymentTime = t
				}
			}

			const insertFailedPaymentQ = `
				INSERT INTO payments (
					mandate_id, amount, payment_date, status, processed_by, transaction_reference, created_at
				) VALUES (?, 0, ?, 'Failed', NULL, NULL, NOW());
			`
			if _, err := h.DB.Exec(insertFailedPaymentQ, mandateID, paymentTime); err != nil {
				log.Printf("CrdbCallback: failed to insert failed payment: %v", err)
			}

			respBody["mandate_id"] = mandateID
			respBody["payment_status"] = "Failed"
			respBody["message"] = "payment callback received with status Failed"

		case "insufficient_amount":
			var dataIns CrdbPaymentFailureData
			if err := json.Unmarshal(payload.Data, &dataIns); err != nil {
				log.Printf("CrdbCallback: failed to decode PAYMENT_STATUS insufficient data: %v", err)
				break
			}

			paymentTime := time.Now()
			if dataIns.CollectionDate != "" {
				if t, err := time.Parse("2006-01-02", dataIns.CollectionDate); err == nil {
					paymentTime = t
				}
			}

			const insertInsufficientPaymentQ = `
				INSERT INTO payments (
					mandate_id, amount, payment_date, status, processed_by, transaction_reference, created_at
				) VALUES (?, 0, ?, 'Insufficient Amount', NULL, NULL, NOW());
			`
			if _, err := h.DB.Exec(insertInsufficientPaymentQ, mandateID, paymentTime); err != nil {
				log.Printf("CrdbCallback: failed to insert insufficient-amount payment: %v", err)
			}

			respBody["mandate_id"] = mandateID
			respBody["payment_status"] = "Insufficient Amount"
			respBody["message"] = "payment callback received with status Insufficient Amount"
		}
	default:
		log.Printf("CrdbCallback: unknown callbackType=%s", payload.CallbackType)
		http.Error(w, "unknown callback type", http.StatusBadRequest)
		return
	}

writeResponse:
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(respBody)
}
