package handlers

import (
	"bytes"
	"chogo_crdb_backend/models"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/google/uuid"
)

type MandatesHandler struct {
	DB *sql.DB
}

// crdbConfig holds runtime configuration for CRDB/SIMBANKING integration.
type crdbConfig struct {
	PartnerID    string
	HashingSalt  string
	SimbankingEP string
	AuthToken    string
}

func loadCRDBConfig() crdbConfig {
	// We read directly from env here to keep the handler package decoupled
	// from the main Config type; values are also set with sane defaults in config.go.
	getEnv := func(key, fallback string) string {
		if v := os.Getenv(key); v != "" {
			return v
		}
		return fallback
	}

	return crdbConfig{
		PartnerID:    getEnv("CRDB_PARTNER_ID", "fcc19daa-68c9-482e-86cd-a5f1d64cb8d2"),
		HashingSalt:  getEnv("CRDB_HASHING_SALT", "kdaz9/m4nSLNUGoFLc5SPSKG/n63wMBTo9Ws3kvbXELm/D0gbAhJpeyQfvhp+Kv7i78TFg6BvOV+64LYax2JSCJcO5ySF1bLSraJUvYbgmUIMKIzP4TBIJQxzPULIHAylLbLMA=="),
		SimbankingEP: getEnv("SIMBANKING_EP", "https://pre-bbank.co.tz/common/direct-debit/1.0.0/mandate"),
		AuthToken:    getEnv("CRDB_AUTH_TOKEN", ""),
	}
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
		       m.total_amount, m.installment_amount,
		       m.start_date, m.end_date,
		       m.frequency, m.frequency_type,
		       m.status,
		       m.created_at
		FROM mandates m
		JOIN customers c ON m.customer_id = c.id;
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

func (h *MandatesHandler) CreateMandate(w http.ResponseWriter, r *http.Request) {
	var req CreateMandateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		log.Printf("CreateMandate: failed to decode payload: %v", err)
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.CustomerID == 0 || req.TotalAmount <= 0 || req.InstallmentAmount <= 0 || req.StartDate == "" || req.EndDate == "" || req.Frequency <= 0 || req.FrequencyType == "" || req.PhoneNumber == "" || req.DebitAccount == "" {
		log.Printf("CreateMandate: missing required fields: %+v", req)
		http.Error(w, "missing required fields", http.StatusBadRequest)
		return
	}

	// Generate RequestId for CRDB
	requestID := uuid.New().String()
	cfg := loadCRDBConfig()
	checksum := generateChecksum(requestID, req.DebitAccount, cfg.PartnerID, cfg.HashingSalt)

	// For now we don't have the authenticated user id in this handler,
	// so we use a fixed system user id = 1 to satisfy the FK on created_by.
	const systemUserID = 1

	// Persist mandate first with pending status
	const insertQ = `
		INSERT INTO mandates (
			customer_id, total_amount, installment_amount,
			start_date, end_date, frequency, frequency_type,
			status, bill_details, created_by, created_at, request_id
		) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING_CRDB', ?, ?, ?, ?);
	`

	now := time.Now()

	// Dates in the request come as DD-MM-YYYY (for CRDB); convert to ISO for MySQL DATE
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
		log.Printf("CreateMandate: DB insert failed: %v", err)
		http.Error(w, "failed to create mandate", http.StatusInternalServerError)
		return
	}

	id, err := res.LastInsertId()
	if err != nil {
		http.Error(w, "failed to read inserted id", http.StatusInternalServerError)
		return
	}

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
	// Log a curl example for troubleshooting with CRDB team
	log.Printf("CreateMandate: CURL example: curl -X POST '%s' -H 'Content-Type: application/json' -H 'Accept: application/json' -H 'checksum: %s' -H 'channel: thirdparty' -d '%s'",
		url, checksum, string(buf))

	httpReq, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(buf))
	if err != nil {
		log.Printf("CreateMandate: failed to build CRDB request: %v", err)
		http.Error(w, "failed to build CRDB request", http.StatusInternalServerError)
		return
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	if cfg.AuthToken != "" {
		httpReq.Header.Set("Authorization", "Bearer "+cfg.AuthToken)
	}
	// Match example curl headers as closely as possible; static values can be adjusted via config later if needed
	httpReq.Header.Set("AppId", "INTERNET")
	httpReq.Header.Set("AppVersion", "3.0.0")
	httpReq.Header.Set("Channel", "IB")
	httpReq.Header.Set("RequestId", requestID)

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		// CRDB network failure – log it, mark mandate as failed on CRDB side,
		// but keep the local mandate so that operations can follow up.
		log.Printf("CreateMandate: CRDB call failed: %v", err)

		const updateQ = `
			UPDATE mandates
			SET status = 'CRDB_FAILED'
			WHERE id = ?;
		`
		if _, dbErr := h.DB.Exec(updateQ, id); dbErr != nil {
			log.Printf("CreateMandate: failed to update mandate status after CRDB failure: %v", dbErr)
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id":           id,
			"status":       "CRDB_FAILED",
			"created_at":   now,
			"customer_id":  req.CustomerID,
			"request_id":   requestID,
			"crdb_message": "Mandate saved locally but CRDB could not be reached",
			"crdb_ref":     nil,
		})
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

	var status string
	if resp.StatusCode == http.StatusOK && crdbResp.StatusCode == 200 && crdbResp.Data != nil {
		status = "SUCCESS"
	} else {
		status = "CRDB_FAILED"
	}

	const updateQ = `
		UPDATE mandates
		SET status = ?
		WHERE id = ?;
	`
	_, _ = h.DB.Exec(updateQ, status, id)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"id":           id,
		"status":       status,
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
	MandateID   int    `json:"mandate_id"`
	Reason      string `json:"reason"`
	RequestedBy string `json:"requested_by"`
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

	const q = `
		UPDATE mandates
		SET status = 'Cancelled'
		WHERE id = ?;
	`

	if _, err := h.DB.Exec(q, req.MandateID); err != nil {
		http.Error(w, "failed to liquidate mandate", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":      true,
		"message": "mandate liquidated",
	})
}
