package handlers

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"sync"
	"time"

	"masco_crdb_backend/models"

	"github.com/google/uuid"
)

type MandatesHandler struct {
	DB *sql.DB

	liquidationPending map[int]time.Time
	liquidationMu      sync.Mutex
}

/* -------------------- HELPERS -------------------- */

func maskToken(token string) string {
	if len(token) <= 6 {
		return "***"
	}
	return token[:3] + "***" + token[len(token)-3:]
}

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

func appendCrdbCallLog(l crdbCallLog) {
	crdbCallLogsMu.Lock()
	defer crdbCallLogsMu.Unlock()

	crdbCallLogs = append([]crdbCallLog{l}, crdbCallLogs...)
	if len(crdbCallLogs) > maxCrdbCallLogs {
		crdbCallLogs = crdbCallLogs[:maxCrdbCallLogs]
	}
}

/* -------------------- LIST MANDATES -------------------- */

func (h *MandatesHandler) ListMandates(w http.ResponseWriter, r *http.Request) {
	const q = `
	SELECT m.id, m.customer_id,
	       CONCAT(c.first_name, ' ', COALESCE(c.middle_name, ''), ' ', c.surname),
	       c.check_number,
	       b.branch_name,
	       m.total_amount, m.installment_amount,
	       m.start_date, m.end_date,
	       m.frequency, m.frequency_type,
	       m.status, m.created_at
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
			http.Error(w, "scan failed", http.StatusInternalServerError)
			return
		}

		var totalPaid float64
		h.DB.QueryRow(`
			SELECT COALESCE(SUM(amount),0)
			FROM payments
			WHERE mandate_id=? AND status='Successful'
		`, m.ID).Scan(&totalPaid)

		if totalPaid >= m.TotalAmount && m.Status != "Cancelled" {
			m.Status = "Fully Paid"
		}

		mandates = append(mandates, m)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(mandates)
}

/* -------------------- CREATE MANDATE -------------------- */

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
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	requestID := uuid.New().String()
	cfg := loadCRDBConfig(h.DB)

	checksumRaw := sha256.Sum256([]byte(requestID + req.DebitAccount + cfg.PartnerID + cfg.HashingSalt))
	checksum := hex.EncodeToString(checksumRaw[:])

	payload := map[string]string{
		"Checksum":          checksum,
		"PartnerId":         cfg.PartnerID,
		"PhoneNumber":       req.PhoneNumber,
		"DebitAccount":      req.DebitAccount,
		"TotalAmount":       fmt.Sprintf("%.2f", req.TotalAmount),
		"InstallmentAmount": fmt.Sprintf("%.2f", req.InstallmentAmount),
		"StartDate":         req.StartDate,
		"EndDate":           req.EndDate,
		"FrequencyType":     req.FrequencyType,
		"Frequency":         fmt.Sprintf("%d", req.Frequency),
		"BillDetails":       req.BillDetails,
	}

	body, _ := json.Marshal(payload)

	httpReq, _ := http.NewRequest("POST", cfg.SimbankingEP, bytes.NewBuffer(body))
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	httpReq.Header.Set("RequestId", requestID)
	httpReq.Header.Set("Authorization", "Bearer "+cfg.AuthToken)

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		http.Error(w, "CRDB unreachable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	rawResp, _ := io.ReadAll(resp.Body)

	logEntry := crdbCallLog{
		Time:        time.Now(),
		URL:         cfg.SimbankingEP,
		Checksum:    checksum,
		RequestBody: string(body),
		Curl:        "see logs",
		HTTPStatus:  resp.StatusCode,
		RawResponse: string(rawResp),
	}
	appendCrdbCallLog(logEntry)

	if resp.StatusCode != http.StatusOK {
		http.Error(w, "CRDB rejected mandate", http.StatusBadRequest)
		return
	}

	_, err = h.DB.Exec(`
		INSERT INTO mandates (
			customer_id,total_amount,installment_amount,
			start_date,end_date,frequency,frequency_type,
			status,bill_details,created_by,created_at,request_id
		) VALUES (?,?,?,?,?,?,?,'Waiting Approval',?,1,NOW(),?)
	`,
		req.CustomerID,
		req.TotalAmount,
		req.InstallmentAmount,
		convertDDMMYYYYToISO(req.StartDate),
		convertDDMMYYYYToISO(req.EndDate),
		req.Frequency,
		req.FrequencyType,
		req.BillDetails,
		requestID,
	)

	if err != nil {
		http.Error(w, "DB insert failed", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]any{
		"status":     "SUCCESS",
		"request_id": requestID,
	})
}