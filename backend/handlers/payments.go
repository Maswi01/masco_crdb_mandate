package handlers

import (
	"masco_crdb_backend/models"
	"database/sql"
	"encoding/json"
	"net/http"
)

type PaymentsHandler struct {
	DB *sql.DB
}

func (h *PaymentsHandler) ListPayments(w http.ResponseWriter, r *http.Request) {
	const q = `
		SELECT p.id, p.mandate_id, m.customer_id,
		       CONCAT(c.first_name, ' ', COALESCE(c.middle_name, ''), ' ', c.surname) AS customer_name,
		       b.branch_name,
		       c.check_number,
		       p.amount, p.payment_date, p.status,
		       p.processed_by, p.transaction_reference,
		       p.created_at
		FROM payments p
				const q = `
					SELECT p.id, p.mandate_id, m.customer_id,
					       CONCAT(c.first_name, ' ', COALESCE(c.middle_name, ''), ' ', c.surname) AS customer_name,
					       b.branch_name,
					       c.check_number,
					       p.amount, p.payment_date, p.status,
					       p.processed_by, p.transaction_reference,
					       p.created_at
					FROM payments p
					JOIN mandates m ON p.mandate_id = m.id
					JOIN customers c ON m.customer_id = c.id
					JOIN branches b ON c.branch_id = b.id;
				`
		JOIN mandates m ON p.mandate_id = m.id
	
				// The function ListPayments is being removed as all reporting logic should now be in report.go.
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(payments)
}
