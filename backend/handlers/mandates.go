package handlers

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"masco_crdb_backend/config"
)

// Global CRDB call logs (in-memory, shared)
var (
	crdbCallLogs   []crdbCallLog
	crdbCallLogsMu sync.Mutex
)

// Token manager - replace this with your real implementation (e.g. injected via constructor)
var tokenManager interface {
	GetToken() (string, error)
}

// Handler struct
type MandatesHandler struct {
	DB *sql.DB
}

// Internal log struct
type crdbCallLog struct {
	Time        time.Time
	URL         string
	Checksum    string
	RequestBody string
	Curl        string
	HTTPStatus  int
	CRDBCode    int
	CRDBMessage string
	RawResponse string
}

// Request structs
type CreateMandateRequest struct {
	CustomerID        int     `json:"customer_id"`
	TotalAmount       float64 `json:"total_amount"`
	InstallmentAmount float64 `json:"installment_amount"`
	StartDate         string  `json:"start_date"`     // dd-MM-yyyy
	EndDate           string  `json:"end_date"`       // dd-MM-yyyy
	Frequency         int     `json:"frequency"`
	FrequencyType     string  `json:"frequency_type"`
	PhoneNumber       string  `json:"phone_number"`
	DebitAccount      string  `json:"debit_account"`
	BillDetails       string  `json:"bill_details"`
}

type LiquidateMandateRequest struct {
	MandateID    int    `json:"mandate_id"`
	PhoneNumber  string `json:"phone_number"`
	DebitAccount string `json:"debit_account"`
	RequestID    string `json:"request_id"`
}

// CRDB callback types
type CrdbUnifiedCallback struct {
	CallbackType string          `json:"callbackType"`
	RequestId    string          `json:"requestId"`
	Status       string          `json:"status"`
	Data         json.RawMessage `json:"data"`
}

type CrdbMandateStatusData struct {
	Reference int    `json:"reference"`
	Status    string `json:"status"`
}

type CrdbPaymentStatusData struct {
	Reference            int      `json:"reference"`
	PhoneNumber          *string  `json:"phoneNumber,omitempty"`
	AccountNumber        *string  `json:"accountNumber,omitempty"`
	Amount               *float64 `json:"amount,omitempty"`
	TransferResponse     *string  `json:"transferResponse,omitempty"`
	TransactionReference *string  `json:"transactionReference,omitempty"`
	CollectionDate       *string  `json:"collectionDate,omitempty"`
	TransactionDateTime  *string  `json:"transactionDateTime,omitempty"`
	Remarks              *string  `json:"remarks,omitempty"`
}

type CrdbCallbackPayload struct {
	RequestId string `json:"requestId"`
	Status    string `json:"status"`
}

// Helpers
func convertDDMMYYYYToISO(dateStr string) string {
	if dateStr == "" {
		return ""
	}
	parts := strings.Split(dateStr, "-")
	if len(parts) != 3 {
		return dateStr
	}
	day, month, year := parts[0], parts[1], parts[2]
	if len(day) == 1 {
		day = "0" + day
	}
	if len(month) == 1 {
		month = "0" + month
	}
	return fmt.Sprintf("%s-%s-%s", year, month, day)
}

func loadJWTSecret(db *sql.DB) string {
	cfg := config.LoadConfig()
	return cfg.JWTSecret
}

func loadCRDBConfig(db *sql.DB) config.CRDBConfig {
	// Adjust based on your actual config package
	return config.LoadCRDBConfig() // assuming this exists
}

func appendCrdbCallLog(log crdbCallLog) {
	crdbCallLogsMu.Lock()
	defer crdbCallLogsMu.Unlock()
	crdbCallLogs = append(crdbCallLogs, log)
	if len(crdbCallLogs) > 200 {
		crdbCallLogs = crdbCallLogs[len(crdbCallLogs)-200:]
	}
}

// ================================================
// ENDPOINTS
// ================================================

// GET /api/crdb/recent-calls (for system status UI)
func (h *MandatesHandler) RecentCrdbCalls(w http.ResponseWriter, r *http.Request) {
	type OutboundEntry struct {
		Time        time.Time `json:"time"`
		URL         string    `json:"url"`
		Checksum    string    `json:"checksum"`
		RequestBody string    `json:"request_body"`
		Curl        string    `json:"curl"`
		HTTPStatus  int       `json:"http_status"`
		CRDBCode    int       `json:"crdb_code"`
		CRDBMessage string    `json:"crdb_message"`
		RawResponse string    `json:"raw_response"`
		Direction   string    `json:"direction"`
	}

	crdbCallLogsMu.Lock()
	outbound := make([]OutboundEntry, len(crdbCallLogs))
	for i, log := range crdbCallLogs {
		outbound[i] = OutboundEntry{
			Time:        log.Time,
			URL:         log.URL,
			Checksum:    log.Checksum,
			RequestBody: log.RequestBody,
			Curl:        log.Curl,
			HTTPStatus:  log.HTTPStatus,
			CRDBCode:    log.CRDBCode,
			CRDBMessage: log.CRDBMessage,
			RawResponse: log.RawResponse,
			Direction:   "outbound",
		}
	}
	crdbCallLogsMu.Unlock()

	type CallbackEntry struct {
		ID        int       `json:"id"`
		Type      string    `json:"type"`
		Reference int       `json:"reference"`
		Status    string    `json:"status"`
		RequestId string    `json:"requestId"`
		UpdatedAt time.Time `json:"updatedAt"`
		Direction string    `json:"direction"`
	}

	var callbacks []CallbackEntry

	rows, err := h.DB.Query(`SELECT id, 'mandate' as type, IFNULL(crdb_reference, 0), status, request_id, updated_at FROM mandates ORDER BY updated_at DESC LIMIT 10`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var e CallbackEntry
			rows.Scan(&e.ID, &e.Type, &e.Reference, &e.Status, &e.RequestId, &e.UpdatedAt)
			e.Direction = "callback"
			callbacks = append(callbacks, e)
		}
	}

	rows2, err := h.DB.Query(`SELECT id, 'payment' as type, IFNULL(transaction_reference, 0), status, request_id, updated_at FROM payments ORDER BY updated_at DESC LIMIT 10`)
	if err == nil {
		defer rows2.Close()
		for rows2.Next() {
			var e CallbackEntry
			rows2.Scan(&e.ID, &e.Type, &e.Reference, &e.Status, &e.RequestId, &e.UpdatedAt)
			e.Direction = "callback"
			callbacks = append(callbacks, e)
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(struct {
		Outbound  []OutboundEntry `json:"outbound"`
		Callbacks []CallbackEntry `json:"callbacks"`
	}{
		Outbound:  outbound,
		Callbacks: callbacks,
	})
}

// POST /api/crdb/callback
func (h *MandatesHandler) CrdbUnifiedCallback(w http.ResponseWriter, r *http.Request) {
	var cb CrdbUnifiedCallback
	if err := json.NewDecoder(r.Body).Decode(&cb); err != nil {
		http.Error(w, "invalid callback payload", http.StatusBadRequest)
		return
	}

	switch cb.CallbackType {
	case "REQUEST_STATUS":
		var data CrdbMandateStatusData
		if err := json.Unmarshal(cb.Data, &data); err != nil {
			http.Error(w, "invalid mandate status data", http.StatusBadRequest)
			return
		}
		res, err := h.DB.Exec(`UPDATE mandates SET status = ?, crdb_reference = ? WHERE request_id = ?`, data.Status, data.Reference, cb.RequestId)
		if err != nil {
			http.Error(w, "Database update failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
		rows, _ := res.RowsAffected()
		var respMsg string
		if rows > 0 {
			respMsg = "Mandate status updated to " + data.Status
		} else {
			respMsg = "Mandate not found for update"
		}
		json.NewEncoder(w).Encode(map[string]any{
			"requestId":  cb.RequestId,
			"receivedAt": time.Now(),
			"message":    respMsg,
		})

	case "PAYMENT_STATUS":
		var data CrdbPaymentStatusData
		if err := json.Unmarshal(cb.Data, &data); err != nil {
			http.Error(w, "invalid payment status data", http.StatusBadRequest)
			return
		}
		status := "Failed"
		switch strings.ToLower(cb.Status) {
		case "success":
			status = "Successful"
		case "failed":
			status = "Failed"
		case "insufficient_amount":
			status = "Insufficient Amount"
		}
		res, err := h.DB.Exec(`UPDATE payments SET status = ?, amount = IFNULL(?, amount), payment_date = IFNULL(?, payment_date), transaction_reference = IFNULL(?, transaction_reference), failure_reason = IFNULL(?, failure_reason), processed_at = NOW() WHERE id = ?`,
			status, data.Amount, data.CollectionDate, data.TransactionReference, data.Remarks, data.Reference)
		if err != nil {
			http.Error(w, "Database update failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
		rows, _ := res.RowsAffected()
		var respMsg string
		if rows > 0 {
			respMsg = "Payment status updated to " + status
		} else {
			fmt.Printf("[CRDB CALLBACK PAYMENT NOT FOUND] reference=%v\n", data.Reference)
			respMsg = "Payment record not found for update"
		}
		json.NewEncoder(w).Encode(map[string]any{
			"requestId":  cb.RequestId,
			"receivedAt": time.Now(),
			"message":    respMsg,
		})

	default:
		http.Error(w, "unknown callback type", http.StatusBadRequest)
	}
}

// POST /api/mandates
func (h *MandatesHandler) CreateMandate(w http.ResponseWriter, r *http.Request) {
	var req CreateMandateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	// JWT auth
	userID := 0
	authHeader := r.Header.Get("Authorization")
	jwtSecret := loadJWTSecret(h.DB)
	if strings.HasPrefix(authHeader, "Bearer ") {
		tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
		token, _ := jwt.Parse(tokenStr, func(token *jwt.Token) (interface{}, error) {
			return []byte(jwtSecret), nil
		})
		if claims, ok := token.Claims.(jwt.MapClaims); ok && token.Valid {
			if sub, ok := claims["sub"].(float64); ok {
				userID = int(sub)
			}
		}
	}
	if userID == 0 {
		http.Error(w, "unauthenticated", http.StatusUnauthorized)
		return
	}

	cfg := loadCRDBConfig(h.DB)
	requestID := uuid.New().String()

	debitLast4 := req.DebitAccount
	if len(debitLast4) > 4 {
		debitLast4 = debitLast4[len(debitLast4)-4:]
	}
	inputForHashing := requestID + debitLast4 + cfg.PartnerID + cfg.HashingSalt
	hash := sha256.Sum256([]byte(inputForHashing))
	checksum := hex.EncodeToString(hash[:])

	type crdbMandateRequest struct {
		PartnerId         string `json:"PartnerId"`
		Checksum          string `json:"Checksum"`
		PhoneNumber       string `json:"PhoneNumber"`
		DebitAccount      string `json:"DebitAccount"`
		TotalAmount       string `json:"TotalAmount"`
		InstallmentAmount string `json:"InstallmentAmount"`
		StartDate         string `json:"StartDate"`
		EndDate           string `json:"EndDate"`
		Frequency         string `json:"Frequency"`
		FrequencyType     string `json:"FrequencyType"`
		BillDetails       string `json:"BillDetails"`
	}

	payload := crdbMandateRequest{
		PartnerId:         cfg.PartnerID,
		Checksum:          checksum,
		PhoneNumber:       req.PhoneNumber,
		DebitAccount:      req.DebitAccount,
		TotalAmount:       fmt.Sprintf("%.2f", req.TotalAmount),
		InstallmentAmount: fmt.Sprintf("%.2f", req.InstallmentAmount),
		StartDate:         req.StartDate,
		EndDate:           req.EndDate,
		Frequency:         fmt.Sprintf("%d", req.Frequency),
		FrequencyType:     req.FrequencyType,
		BillDetails:       req.BillDetails,
	}
	body, _ := json.Marshal(payload)

	httpReq, _ := http.NewRequest(http.MethodPost, cfg.SimbankingEP, bytes.NewBuffer(body))
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	token, err := tokenManager.GetToken()
	if err != nil {
		http.Error(w, "failed to get CRDB token", http.StatusBadGateway)
		return
	}
	httpReq.Header.Set("Authorization", "Bearer "+token)
	httpReq.Header.Set("RequestId", requestID)
	httpReq.Header.Set("AppVersion", "3.0.0")
	httpReq.Header.Set("AppId", "INTERNET")
	httpReq.Header.Set("Channel", "IB")

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		http.Error(w, "CRDB unreachable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	rawResp, _ := io.ReadAll(resp.Body)

	curlCmd := fmt.Sprintf(
		"curl -X POST '%s' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Accept: application/json' \\\n  -H 'Authorization: Bearer %s' \\\n  -H 'RequestId: %s' \\\n  -H 'AppVersion: 3.0.0' \\\n  -H 'AppId: INTERNET' \\\n  -H 'Channel: IB' \\\n  -d '%s'",
		cfg.SimbankingEP, token, requestID, strings.ReplaceAll(string(body), "'", "'\\''"),
	)

	appendCrdbCallLog(crdbCallLog{
		Time:        time.Now(),
		URL:         cfg.SimbankingEP,
		Checksum:    checksum,
		RequestBody: string(body),
		Curl:        curlCmd,
		HTTPStatus:  resp.StatusCode,
		RawResponse: string(rawResp),
	})

	if resp.StatusCode != http.StatusOK {
		var crdbErr struct {
			ResponseHeader struct {
				ErrorMessage  string                 `json:"ErrorMessage"`
				ErrorMetadata map[string]interface{} `json:"ErrorMetadata"`
			} `json:"ResponseHeader"`
		}
		msg := "CRDB rejected mandate"
		if json.Unmarshal(rawResp, &crdbErr) == nil {
			if crdbErr.ResponseHeader.ErrorMessage != "" {
				msg = crdbErr.ResponseHeader.ErrorMessage
			}
			// simplistic metadata handling
			if len(crdbErr.ResponseHeader.ErrorMetadata) > 0 {
				for _, v := range crdbErr.ResponseHeader.ErrorMetadata {
					if s, ok := v.(string); ok && s != "" {
						msg += ": " + s
						break
					}
				}
			}
		}
		http.Error(w, msg, http.StatusBadRequest)
		return
	}

	_, err = h.DB.Exec(`
		INSERT INTO mandates (
			customer_id, total_amount, installment_amount,
			start_date, end_date, frequency, frequency_type,
			bill_details, status, created_by, created_at, request_id
		) VALUES (?,?,?,?,?,?,?,?,?,?,NOW(),?)`,
		req.CustomerID, req.TotalAmount, req.InstallmentAmount,
		convertDDMMYYYYToISO(req.StartDate), convertDDMMYYYYToISO(req.EndDate),
		req.Frequency, req.FrequencyType, req.BillDetails,
		"Waiting Approval", userID, requestID,
	)
	if err != nil {
		fmt.Printf("[MANDATE INSERT ERROR] %v\n", err)
		http.Error(w, "db insert failed", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]any{
		"status":     "SUCCESS",
		"request_id": requestID,
	})
}

// POST /api/mandates/liquidate
func (h *MandatesHandler) LiquidateMandate(w http.ResponseWriter, r *http.Request) {
	var req LiquidateMandateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}
	if req.MandateID == 0 {
		http.Error(w, "mandate_id required", http.StatusBadRequest)
		return
	}

	var customerID int
	var originalRequestID string
	err := h.DB.QueryRow("SELECT customer_id, request_id FROM mandates WHERE id = ?", req.MandateID).
		Scan(&customerID, &originalRequestID)
	if err != nil {
		http.Error(w, "Invalid mandate_id or mandate not found", http.StatusBadRequest)
		return
	}

	today := time.Now()
	tomorrow := today.Add(24 * time.Hour)
	startDate := today.Format("02-01-2006")
	endDate := tomorrow.Format("02-01-2006")

	liquidationReq := CreateMandateRequest{
		CustomerID:        customerID,
		TotalAmount:       0,
		InstallmentAmount: 0,
		StartDate:         startDate,
		EndDate:           endDate,
		Frequency:         1,
		FrequencyType:     "DAILY",
		PhoneNumber:       req.PhoneNumber,
		DebitAccount:      req.DebitAccount,
		BillDetails:       "Liquidation",
	}

	requestID := originalRequestID // Reuse original request ID

	// JWT auth (same as CreateMandate)
	userID := 0
	authHeader := r.Header.Get("Authorization")
	jwtSecret := loadJWTSecret(h.DB)
	if strings.HasPrefix(authHeader, "Bearer ") {
		tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
		token, _ := jwt.Parse(tokenStr, func(token *jwt.Token) (interface{}, error) {
			return []byte(jwtSecret), nil
		})
		if claims, ok := token.Claims.(jwt.MapClaims); ok && token.Valid {
			if sub, ok := claims["sub"].(float64); ok {
				userID = int(sub)
			}
		}
	}
	if userID == 0 {
		http.Error(w, "unauthenticated", http.StatusUnauthorized)
		return
	}

	cfg := loadCRDBConfig(h.DB)

	debitLast4 := liquidationReq.DebitAccount
	if len(debitLast4) > 4 {
		debitLast4 = debitLast4[len(debitLast4)-4:]
	}
	inputForHashing := requestID + debitLast4 + cfg.PartnerID + cfg.HashingSalt
	hash := sha256.Sum256([]byte(inputForHashing))
	checksum := hex.EncodeToString(hash[:])

	type crdbMandateRequest struct {
		PartnerId         string `json:"PartnerId"`
		Checksum          string `json:"Checksum"`
		PhoneNumber       string `json:"PhoneNumber"`
		DebitAccount      string `json:"DebitAccount"`
		TotalAmount       string `json:"TotalAmount"`
		InstallmentAmount string `json:"InstallmentAmount"`
		StartDate         string `json:"StartDate"`
		EndDate           string `json:"EndDate"`
		Frequency         string `json:"Frequency"`
		FrequencyType     string `json:"FrequencyType"`
		BillDetails       string `json:"BillDetails"`
	}

	payload := crdbMandateRequest{
		PartnerId:         cfg.PartnerID,
		Checksum:          checksum,
		PhoneNumber:       liquidationReq.PhoneNumber,
		DebitAccount:      liquidationReq.DebitAccount,
		TotalAmount:       "0.00",
		InstallmentAmount: "0.00",
		StartDate:         startDate,
		EndDate:           endDate,
		Frequency:         "1",
		FrequencyType:     "DAILY",
		BillDetails:       liquidationReq.BillDetails,
	}
	body, _ := json.Marshal(payload)

	httpReq, _ := http.NewRequest(http.MethodPost, cfg.SimbankingEP, bytes.NewBuffer(body))
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	token, err := tokenManager.GetToken()
	if err != nil {
		http.Error(w, "failed to get CRDB token", http.StatusBadGateway)
		return
	}
	httpReq.Header.Set("Authorization", "Bearer "+token)
	httpReq.Header.Set("RequestId", requestID)
	httpReq.Header.Set("AppVersion", "3.0.0")
	httpReq.Header.Set("AppId", "INTERNET")
	httpReq.Header.Set("Channel", "IB")

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		http.Error(w, "CRDB unreachable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	rawResp, _ := io.ReadAll(resp.Body)

	if resp.StatusCode != http.StatusOK {
		var crdbErr struct {
			ResponseHeader struct {
				ErrorMessage  string                 `json:"ErrorMessage"`
				ErrorMetadata map[string]interface{} `json:"ErrorMetadata"`
			} `json:"ResponseHeader"`
		}
		msg := "CRDB rejected liquidation"
		if json.Unmarshal(rawResp, &crdbErr) == nil {
			if crdbErr.ResponseHeader.ErrorMessage != "" {
				msg = crdbErr.ResponseHeader.ErrorMessage
			}
			if len(crdbErr.ResponseHeader.ErrorMetadata) > 0 {
				for _, v := range crdbErr.ResponseHeader.ErrorMetadata {
					if s, ok := v.(string); ok && s != "" {
						msg += ": " + s
						break
					}
				}
			}
		}
		http.Error(w, msg, http.StatusBadRequest)
		return
	}

	curlCmd := fmt.Sprintf(
		"curl -X POST '%s' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Accept: application/json' \\\n  -H 'Authorization: Bearer %s' \\\n  -H 'RequestId: %s' \\\n  -H 'AppVersion: 3.0.0' \\\n  -H 'AppId: INTERNET' \\\n  -H 'Channel: IB' \\\n  -d '%s'",
		cfg.SimbankingEP, token, requestID, strings.ReplaceAll(string(body), "'", "'\\''"),
	)

	appendCrdbCallLog(crdbCallLog{
		Time:        time.Now(),
		URL:         cfg.SimbankingEP,
		Checksum:    checksum,
		RequestBody: string(body),
		Curl:        curlCmd,
		HTTPStatus:  resp.StatusCode,
		RawResponse: string(rawResp),
	})

	_, err = h.DB.Exec(`UPDATE mandates SET status = 'Cancelled' WHERE request_id = ?`, requestID)
	if err != nil {
		fmt.Printf("[LIQUIDATION UPDATE ERROR] %v\n", err)
		http.Error(w, "db update failed", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]any{
		"status":     "SUCCESS",
		"request_id": requestID,
	})
}

// Legacy callback (if still needed)
func (h *MandatesHandler) CrdbCallback(w http.ResponseWriter, r *http.Request) {
	var payload CrdbCallbackPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, "invalid callback", http.StatusBadRequest)
		return
	}

	if payload.RequestId != "" {
		_, err := h.DB.Exec(`UPDATE mandates SET status = 'Active' WHERE request_id = ?`, payload.RequestId)
		if err != nil {
			http.Error(w, "db update failed", http.StatusInternalServerError)
			return
		}
	}

	json.NewEncoder(w).Encode(map[string]any{
		"ok":         true,
		"requestId":  payload.RequestId,
		"receivedAt": time.Now(),
	})
}