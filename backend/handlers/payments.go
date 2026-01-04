package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
)

type PaymentsHandler struct {
	DB *sql.DB
}

func (h *PaymentsHandler) ListPayments(w http.ResponseWriter, r *http.Request) {

}

// HandlePaymentCallback processes CRDB payment status callbacks
func (h *PaymentsHandler) HandlePaymentCallback(requestId string, status string, data CrdbPaymentStatusData, rawData json.RawMessage, logCallback func(string, string, int, string, *string, *float64, *string, json.RawMessage)) error {
	// Check if mandate exists and is Active
	var mandateID int
	var mandateStatus string
	err := h.DB.QueryRow(`SELECT id, status FROM mandates WHERE request_id = ?`, requestId).Scan(&mandateID, &mandateStatus)
	if err != nil {
		return err
	}

	if mandateStatus != "Active" {
		return sql.ErrNoRows // Mandate not active
	}

	// Log callback
	logCallback("payment", requestId, data.Reference, status, data.Remarks, data.Amount, data.TransactionReference, rawData)

	// Normalize status
	paymentStatus := "Failed"
	switch strings.ToLower(status) {
	case "success":
		paymentStatus = "Successful"
	case "failed":
		paymentStatus = "Failed"
	case "insufficient_amount":
		paymentStatus = "Insufficient Amount"
	}

	// Set amount to 0 for failed/insufficient payments
	amount := data.Amount
	if paymentStatus != "Successful" {
		amount = new(float64)
		*amount = 0
	}

	// INSERT new payment record
	_, err = h.DB.Exec(`
		INSERT INTO payments (mandate_id, amount, status, transaction_reference, failure_reason, payment_date, processed_at, created_at)
		VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
	`,
		mandateID,
		amount,
		paymentStatus,
		data.TransactionReference,
		data.Remarks,
		data.CollectionDate)

	return err
}
