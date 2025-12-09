package handlers

import (
	"chogo_crdb_backend/models"
	"database/sql"
	"encoding/json"
	"net/http"
)

type PaymentsHandler struct {
	DB *sql.DB
}

func (h *PaymentsHandler) ListPayments(w http.ResponseWriter, r *http.Request) {
	const q = `
		SELECT p.id, p.mandate_id,
		       CONCAT(c.first_name, ' ', COALESCE(c.middle_name, ''), ' ', c.surname) AS customer_name,
		       p.amount, p.payment_date, p.status,
		       p.processed_by, p.transaction_reference,
		       p.created_at
		FROM payments p
		JOIN mandates m ON p.mandate_id = m.id
		JOIN customers c ON m.customer_id = c.id;
	`

	rows, err := h.DB.Query(q)
	if err != nil {
		http.Error(w, "failed to query payments", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var payments []models.Payment
	for rows.Next() {
		var p models.Payment
		if err := rows.Scan(
			&p.ID,
			&p.MandateID,
			&p.CustomerName,
			&p.Amount,
			&p.PaymentDate,
			&p.Status,
			&p.ProcessedBy,
			&p.TransactionRef,
			&p.CreatedAt,
		); err != nil {
			http.Error(w, "failed to scan row", http.StatusInternalServerError)
			return
		}
		payments = append(payments, p)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(payments)
}
