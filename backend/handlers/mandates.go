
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
   "sync"
   "time"
   "strings"
   "github.com/golang-jwt/jwt/v5"
   "github.com/google/uuid"
   "masco_crdb_backend/config"
)

// RecentCrdbCalls returns the most recent CRDB callbacks for system status UI
func (h *MandatesHandler) RecentCrdbCalls(w http.ResponseWriter, r *http.Request) {
   // Outbound requests (from in-memory crdbCallLogs)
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

   // Call logs (outbound)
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

   // Callbacks (from mandates/payments, all rows)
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
		   if err := rows.Scan(&e.ID, &e.Type, &e.Reference, &e.Status, &e.RequestId, &e.UpdatedAt); err == nil {
			   e.Direction = "callback"
			   callbacks = append(callbacks, e)
		   }
	   }
   }
   rows2, err2 := h.DB.Query(`SELECT id, 'payment' as type, IFNULL(transaction_reference, 0), status, request_id, updated_at FROM payments ORDER BY updated_at DESC LIMIT 10`)
   if err2 == nil {
	   defer rows2.Close()
	   for rows2.Next() {
		   var e CallbackEntry
		   if err := rows2.Scan(&e.ID, &e.Type, &e.Reference, &e.Status, &e.RequestId, &e.UpdatedAt); err == nil {
			   e.Direction = "callback"
			   callbacks = append(callbacks, e)
		   }
	   }
   }

	var resp *http.Response
	var errDo error
	var rawResp []byte
	resp, errDo = client.Do(httpReq)
	if errDo != nil {
		// Log the outbound attempt even if request fails
		curlCmd := fmt.Sprintf(
			"curl -X POST '%s' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Accept: application/json' \\\n  -H 'Authorization: Bearer %s' \\\n  -H 'RequestId: %s' \\\n  -H 'AppVersion: 3.0.0' \\\n  -H 'AppId: INTERNET' \\\n  -H 'Channel: IB' \\\n  -d '%s'",
			cfg.SimbankingEP,
			token,
			requestID,
			string(body),
		)
		appendCrdbCallLog(crdbCallLog{
			Time:        time.Now(),
			URL:         cfg.SimbankingEP,
			Checksum:    checksum,
			RequestBody: string(body),
			Curl:        curlCmd,
			HTTPStatus:  0,
			RawResponse: errDo.Error(),
		})
		http.Error(w, "CRDB unreachable", http.StatusBadGateway)
		return
	}
   w.Header().Set("Content-Type", "application/json")
   _ = json.NewEncoder(w).Encode(struct {
	   Outbound  []OutboundEntry  `json:"outbound"`
	   Callbacks []CallbackEntry  `json:"callbacks"`
   }{
	   Outbound:  outbound,
	   Callbacks: callbacks,
   })
}

// Unified CRDB callback handler for both mandate and payment status updates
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

// POST /api/crdb/callback
func (h *MandatesHandler) CrdbUnifiedCallback(w http.ResponseWriter, r *http.Request) {
   var cb CrdbUnifiedCallback
   if err := json.NewDecoder(r.Body).Decode(&cb); err != nil {
	   http.Error(w, "invalid callback payload", http.StatusBadRequest)
	   return
   }

   switch cb.CallbackType {
   case "REQUEST_STATUS": {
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
	   _ = json.NewEncoder(w).Encode(map[string]any{
		   "requestId":  cb.RequestId,
		   "receivedAt": time.Now(),
		   "message":    respMsg,
	   })
	   return
   }
   case "PAYMENT_STATUS": {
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
		   status,
		   data.Amount,
		   data.CollectionDate,
		   data.TransactionReference,
		   data.Remarks,
		   data.Reference,
	   )
	   rows, _ := res.RowsAffected()
	   var respMsg string
	   if err != nil {
		   http.Error(w, "Database update failed: "+err.Error(), http.StatusInternalServerError)
		   return
	   } else if rows > 0 {
		   respMsg = "Payment status updated to " + status
	   } else {
		   fmt.Printf("[CRDB CALLBACK PAYMENT NOT FOUND] reference=%v\n", data.Reference)
		   respMsg = "Payment record not found for update"
	   }
	   _ = json.NewEncoder(w).Encode(map[string]any{
		   "requestId":  cb.RequestId,
		   "receivedAt": time.Now(),
		   "message":    respMsg,
	   })
	   return
   }
   default:
	   http.Error(w, "unknown callbackType", http.StatusBadRequest)
	   return
   }
}

// MandatesHandler handles mandate-related endpoints
type MandatesHandler struct {
    DB *sql.DB
    liquidationMu sync.Mutex
    liquidationPending map[int]time.Time
}

// convertDDMMYYYYToISO converts a date from dd-MM-yyyy to yyyy-MM-dd. If already in yyyy-MM-dd or invalid, returns as is.
func convertDDMMYYYYToISO(d string) string {
    t, err := time.Parse("02-01-2006", d)
    if err == nil {
        return t.Format("2006-01-02")
    }
    // If already yyyy-MM-dd or invalid, return as is
    return d
}

// Global TokenManager instance
var tokenManager = NewTokenManager()

/* =========================================================
   CREATE MANDATE
========================================================= */

type CreateMandateRequest struct {
	CustomerID        int     `json:"customer_id"`
	TotalAmount       float64 `json:"total_amount"`
	InstallmentAmount float64 `json:"installment_amount"`
	StartDate         string  `json:"start_date"`
	EndDate           string  `json:"end_date"`
	Frequency         int     `json:"frequency"`
	FrequencyType     string  `json:"frequency_type"`
	PhoneNumber       string  `json:"phone_number"`
	DebitAccount      string  `json:"debit_account"`
	BillDetails       string  `json:"bill_details"`
	CreatedBy         int     `json:"created_by"` // Optionally allow frontend to supply, but will override from JWT
}

func (h *MandatesHandler) CreateMandate(w http.ResponseWriter, r *http.Request) {
	var req CreateMandateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}
	// Extract user id from JWT using secret from config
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

	// Use last 4 digits of debit account for checksum
	debitLast4 := req.DebitAccount
	if len(debitLast4) > 4 {
		debitLast4 = debitLast4[len(debitLast4)-4:]
	}
	inputForHashing := requestID + debitLast4 + cfg.PartnerID + cfg.HashingSalt
	hash := sha256.Sum256([]byte(inputForHashing))
	checksum := hex.EncodeToString(hash[:])

	// Use struct with PascalCase JSON tags to match CRDB API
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

	httpReq, _ := http.NewRequest(
		http.MethodPost,
		cfg.SimbankingEP,
		bytes.NewBuffer(body),
	)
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

	// Build curl command for frontend display
	curlCmd := fmt.Sprintf(
		"curl -X POST '%s' \\\n+  -H 'Content-Type: application/json' \\\n+  -H 'Accept: application/json' \\\n+  -H 'Authorization: Bearer %s' \\\n+  -H 'RequestId: %s' \\\n+  -H 'AppVersion: 3.0.0' \\\n+  -H 'AppId: INTERNET' \\\n+  -H 'Channel: IB' \\\n+  -d '%s'",
		cfg.SimbankingEP,
		token,
		requestID,
		string(body),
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
		// Try to parse JSON error from CRDB
		var crdbErr struct {
			ResponseHeader struct {
				StatusCode    int                    `json:"StatusCode"`
				StatusMessage string                 `json:"StatusMessage"`
				StatusDesc    string                 `json:"StatusDesc"`
				ErrorCode     string                 `json:"ErrorCode"`
				ErrorMessage  string                 `json:"ErrorMessage"`
				ErrorMetadata map[string]interface{} `json:"ErrorMetadata"`
			} `json:"ResponseHeader"`
		}
		msg := "CRDB rejected mandate"
		if err := json.Unmarshal(rawResp, &crdbErr); err == nil {
			if crdbErr.ResponseHeader.ErrorMessage != "" {
				msg = crdbErr.ResponseHeader.ErrorMessage
			}
			// If ErrorMetadata has a value, append it
			if crdbErr.ResponseHeader.ErrorMetadata != nil && len(crdbErr.ResponseHeader.ErrorMetadata) > 0 {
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

	// Debug: log what is being inserted
	fmt.Printf("[MANDATE INSERT] customer_id=%v, total_amount=%v, installment_amount=%v, start_date=%v, end_date=%v, frequency=%v, frequency_type=%v, request_id=%v\n",
		req.CustomerID,
		req.TotalAmount,
		req.InstallmentAmount,
		convertDDMMYYYYToISO(req.StartDate),
		convertDDMMYYYYToISO(req.EndDate),
		req.Frequency,
		req.FrequencyType,
		requestID,
	)

	_, err = h.DB.Exec(`
		INSERT INTO mandates (
			customer_id, total_amount, installment_amount,
			start_date, end_date, frequency, frequency_type,
			bill_details, status, created_by, created_at, request_id
		) VALUES (?,?,?,?,?,?,?,?,?,?,NOW(),?)
	`,
		req.CustomerID,
		req.TotalAmount,
		req.InstallmentAmount,
		convertDDMMYYYYToISO(req.StartDate),
		convertDDMMYYYYToISO(req.EndDate),
		req.Frequency,
		req.FrequencyType,
		req.BillDetails,
		"Waiting Approval",
		userID,
		requestID,
	)

	if err != nil {
		fmt.Printf("[MANDATE INSERT ERROR] %v\n", err)
		http.Error(w, "db insert failed", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":     "SUCCESS",
		"request_id": requestID,
	})
}

func loadJWTSecret(db *sql.DB) string {
	// If you have a global config, use that instead of DB
	// Here, we just call LoadConfig from config.go
	// You may want to optimize this to avoid loading config on every request
	cfg := config.LoadConfig()
	return cfg.JWTSecret
}

/* =========================================================
   LIQUIDATE MANDATE
========================================================= */

type LiquidateMandateRequest struct {
	MandateID   int    `json:"mandate_id"`
	PhoneNumber string `json:"phone_number"`
	DebitAccount string `json:"debit_account"`
	RequestID   string `json:"request_id"`
}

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

	// Fetch customer_id and request_id from the mandate record using the provided mandate_id
	var customerID int
	var originalRequestID string
	err := h.DB.QueryRow("SELECT customer_id, request_id FROM mandates WHERE id = ?", req.MandateID).Scan(&customerID, &originalRequestID)
	if err != nil {
		http.Error(w, "Invalid mandate_id or mandate not found", http.StatusBadRequest)
		return
	}

	today := time.Now()
	tomorrow := today.Add(24 * time.Hour)
	// Format as dd-MM-yyyy for CRDB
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
		BillDetails:       "Liquidation", // Optionally fill from frontend or fetch if needed
		CreatedBy:         0, // will be set from JWT below
	}

	requestID := originalRequestID // Use original mandate's request ID

	// Extract user id from JWT (same as CreateMandate)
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

	// Prepare CRDB request (reuse logic from CreateMandate)
	cfg := loadCRDBConfig(h.DB)
	// Use the original request ID from the frontend, do not generate a new one
	// requestID is already set from req.RequestID above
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

	httpReq, _ := http.NewRequest(
		http.MethodPost,
		cfg.SimbankingEP,
		bytes.NewBuffer(body),
	)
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

	// Try to parse CRDB error details if not 200
	if resp.StatusCode != http.StatusOK {
		// Try to parse JSON error from CRDB
		var crdbErr struct {
			ResponseHeader struct {
				StatusCode    int                    `json:"StatusCode"`
				StatusMessage string                 `json:"StatusMessage"`
				StatusDesc    string                 `json:"StatusDesc"`
				ErrorCode     string                 `json:"ErrorCode"`
				ErrorMessage  string                 `json:"ErrorMessage"`
				ErrorMetadata map[string]interface{} `json:"ErrorMetadata"`
			} `json:"ResponseHeader"`
		}
		msg := "CRDB rejected liquidation"
		if err := json.Unmarshal(rawResp, &crdbErr); err == nil {
			if crdbErr.ResponseHeader.ErrorMessage != "" {
				msg = crdbErr.ResponseHeader.ErrorMessage
			}
			// If ErrorMetadata has a value, append it
			if crdbErr.ResponseHeader.ErrorMetadata != nil && len(crdbErr.ResponseHeader.ErrorMetadata) > 0 {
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

	// Build curl command for frontend display
	curlCmd := fmt.Sprintf(
		"curl -X POST '%s' \\\n+  -H 'Content-Type: application/json' \\\n+  -H 'Accept: application/json' \\\n+  -H 'Authorization: Bearer %s' \\\n+  -H 'RequestId: %s' \\\n+  -H 'AppVersion: 3.0.0' \\\n+  -H 'AppId: INTERNET' \\\n+  -H 'Channel: IB' \\\n+  -d '%s'",
		cfg.SimbankingEP,
		token,
		requestID,
		string(body),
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
		http.Error(w, "CRDB rejected liquidation", http.StatusBadRequest)
		return
	}


	// Update the status of the existing mandate to 'Cancelled'
	_, err = h.DB.Exec(`UPDATE mandates SET status = 'Cancelled' WHERE request_id = ?`, requestID)
	if err != nil {
		fmt.Printf("[LIQUIDATION UPDATE ERROR] %v\n", err)
		http.Error(w, "db update failed", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":     "SUCCESS",
		"request_id": requestID,
	})
}

/* =========================================================
   CRDB CALLBACK
========================================================= */

type CrdbCallbackPayload struct {
	RequestId string `json:"requestId"`
	Status    string `json:"status"`
}

func (h *MandatesHandler) CrdbCallback(w http.ResponseWriter, r *http.Request) {
	var payload CrdbCallbackPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, "invalid callback", http.StatusBadRequest)
		return
	}

	// If requestId is present, update mandate status to 'Active'
	if payload.RequestId != "" {
		_, err := h.DB.Exec(`UPDATE mandates SET status = 'Active' WHERE request_id = ?`, payload.RequestId)
		if err != nil {
			fmt.Printf("[CRDB CALLBACK UPDATE ERROR] %v\n", err)
			http.Error(w, "db update failed", http.StatusInternalServerError)
			return
		}
	}

	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":         true,
		"requestId":  payload.RequestId,
		"receivedAt": time.Now(),
	})
	}