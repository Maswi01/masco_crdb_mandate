package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"time"
)

// ReportHandler handles report-related endpoints
type ReportHandler struct {
	DB *sql.DB
}

type MandateReport struct {
	ID                int       `json:"id"`
	CustomerID        int       `json:"customer_id"`
	TotalAmount       float64   `json:"total_amount"`
	InstallmentAmount float64   `json:"installment_amount"`
	StartDate         string    `json:"start_date"`
	EndDate           string    `json:"end_date"`
	Frequency         int       `json:"frequency"`
	FrequencyType     string    `json:"frequency_type"`
	Status            string    `json:"status"`
	CreatedAt         time.Time `json:"created_at"`
	CustomerName      *string   `json:"customer_name,omitempty"`
	CheckNumber       *string   `json:"check_number,omitempty"`
	BranchName        *string   `json:"branch_name,omitempty"`
	PhoneNumber       *string   `json:"phone_number,omitempty"`
	AccountNumber     *string   `json:"account_number,omitempty"`
}

type PaymentReport struct {
	ID           int     `json:"id"`
	MandateID    int     `json:"mandate_id"`
	Amount       float64 `json:"amount"`
	PaymentDate  *string `json:"payment_date"`
	Status       string  `json:"status"`
	CustomerName *string `json:"customer_name,omitempty"`
	CheckNumber  *string `json:"check_number,omitempty"`
	BranchName   *string `json:"branch_name,omitempty"`
}

func (h *ReportHandler) ListMandatesReport(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	userIDAny := r.Context().Value(UserIDKey)
	userID, ok := userIDAny.(int)
	if !ok || userID <= 0 {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	hasAllBranches, branchIDs, err := getUserBranchScope(h.DB, userID)
	if err != nil {
		http.Error(w, "failed to resolve branch access", http.StatusForbidden)
		return
	}

	query := `
		SELECT m.id, m.customer_id, m.total_amount, m.installment_amount,
			m.start_date, m.end_date, m.frequency, m.frequency_type,
			m.status, m.created_at,
			CONCAT(c.first_name, ' ', IFNULL(c.middle_name, ''), ' ', c.surname) AS customer_name,
			c.check_number, b.branch_name, c.phone_number, c.account_number
		FROM mandates m
		LEFT JOIN customers c ON m.customer_id = c.id
		LEFT JOIN branches b ON c.branch_id = b.id
	`
	args := make([]any, 0)
	if !hasAllBranches {
		query += " WHERE c.branch_id IN (" + inClausePlaceholders(len(branchIDs)) + ")"
		for _, id := range branchIDs {
			args = append(args, id)
		}
	}
	query += " ORDER BY m.created_at DESC"

	rows, err := h.DB.Query(query, args...)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "failed to fetch mandates"})
		return
	}
	defer rows.Close()

	var out []MandateReport
	for rows.Next() {
		var m MandateReport
		var customerName, checkNumber, branchName sql.NullString
		var phoneNumber, accountNumber sql.NullString
		if err := rows.Scan(
			&m.ID,
			&m.CustomerID,
			&m.TotalAmount,
			&m.InstallmentAmount,
			&m.StartDate,
			&m.EndDate,
			&m.Frequency,
			&m.FrequencyType,
			&m.Status,
			&m.CreatedAt,
			&customerName,
			&checkNumber,
			&branchName,
			&phoneNumber,
			&accountNumber,
		); err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "scan error"})
			return
		}
		if customerName.Valid {
			m.CustomerName = &customerName.String
		} else {
			m.CustomerName = nil
		}
		if checkNumber.Valid {
			m.CheckNumber = &checkNumber.String
		} else {
			m.CheckNumber = nil
		}
		if branchName.Valid {
			m.BranchName = &branchName.String
		} else {
			m.BranchName = nil
		}
		if phoneNumber.Valid {
			m.PhoneNumber = &phoneNumber.String
		} else {
			m.PhoneNumber = nil
		}
		if accountNumber.Valid {
			m.AccountNumber = &accountNumber.String
		} else {
			m.AccountNumber = nil
		}
		out = append(out, m)
	}

	_ = json.NewEncoder(w).Encode(out)
}

func (h *ReportHandler) ListPaymentsReport(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	userIDAny := r.Context().Value(UserIDKey)
	userID, ok := userIDAny.(int)
	if !ok || userID <= 0 {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	hasAllBranches, branchIDs, err := getUserBranchScope(h.DB, userID)
	if err != nil {
		http.Error(w, "failed to resolve branch access", http.StatusForbidden)
		return
	}

	query := `
		 SELECT p.id, p.mandate_id, p.amount, p.payment_date AS paid_at, p.status,
			 CONCAT(c.first_name, ' ', IFNULL(c.middle_name, ''), ' ', c.surname) AS customer_name,
			 c.check_number, b.branch_name
		 FROM payments p
		 LEFT JOIN mandates m ON p.mandate_id = m.id
		 LEFT JOIN customers c ON m.customer_id = c.id
		 LEFT JOIN branches b ON c.branch_id = b.id
	`
	args := make([]any, 0)
	if !hasAllBranches {
		query += " WHERE c.branch_id IN (" + inClausePlaceholders(len(branchIDs)) + ")"
		for _, id := range branchIDs {
			args = append(args, id)
		}
	}
	query += " ORDER BY p.payment_date DESC"

	rows, err := h.DB.Query(query, args...)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "failed to fetch payments"})
		return
	}
	defer rows.Close()

	var out []PaymentReport
	for rows.Next() {
		var p PaymentReport
		var paymentDate sql.NullString
		var customerName, checkNumber, branchName sql.NullString
		if err := rows.Scan(
			&p.ID,
			&p.MandateID,
			&p.Amount,
			&paymentDate,
			&p.Status,
			&customerName,
			&checkNumber,
			&branchName,
		); err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "scan error"})
			return
		}
		if paymentDate.Valid {
			p.PaymentDate = &paymentDate.String
		} else {
			p.PaymentDate = nil
		}
		if customerName.Valid {
			p.CustomerName = &customerName.String
		} else {
			p.CustomerName = nil
		}
		if checkNumber.Valid {
			p.CheckNumber = &checkNumber.String
		} else {
			p.CheckNumber = nil
		}
		if branchName.Valid {
			p.BranchName = &branchName.String
		} else {
			p.BranchName = nil
		}
		out = append(out, p)
	}

	_ = json.NewEncoder(w).Encode(out)
}
