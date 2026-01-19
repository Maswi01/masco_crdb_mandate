package handlers

import (
	"database/sql"
	"encoding/json"
	"log"
	"masco_crdb_backend/models"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-sql-driver/mysql"
)

type CustomersHandler struct {
	DB          *sql.DB
	AuditLogger *AuditLogger
}

// Branch represents a bank branch for dropdowns and listings.
type Branch struct {
	ID           int    `json:"id"`
	BranchName   string `json:"branch_name"`
	BranchCode   string `json:"branch_code"`
	Location     string `json:"location"`
	ContactPhone string `json:"contact_phone"`
}

// CreateBranchRequest represents payload to create a new branch.
type CreateBranchRequest struct {
	BranchName   string `json:"branch_name"`
	BranchCode   string `json:"branch_code"`
	Location     string `json:"location"`
	ContactPhone string `json:"contact_phone"`
}

func (h *CustomersHandler) ListCustomers(w http.ResponseWriter, r *http.Request) {
	queryParams := r.URL.Query()
	pageStr := queryParams.Get("page")
	pageSizeStr := queryParams.Get("page_size")
	search := strings.TrimSpace(queryParams.Get("search"))
	usePagination := pageStr != "" || pageSizeStr != "" || search != ""

	page := 1
	pageSize := 20
	if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
		page = p
	}
	if ps, err := strconv.Atoi(pageSizeStr); err == nil && ps > 0 && ps <= 200 {
		pageSize = ps
	}

	// If no pagination/search params provided, return full list (backwards compatible)
	if !usePagination {
		const q = `
			SELECT c.id, c.first_name, c.middle_name, c.surname,
			       c.check_number, c.account_number, c.phone_number,
			       c.branch_id, b.branch_name, c.status, c.created_at
			FROM customers c
			JOIN branches b ON c.branch_id = b.id
			WHERE c.deleted_at IS NULL;
		`
		rows, err := h.DB.Query(q)
		if err != nil {
			http.Error(w, "failed to query customers", http.StatusInternalServerError)
			return
		}
		defer rows.Close()

		var customers []models.Customer
		for rows.Next() {
			var c models.Customer
			if err := rows.Scan(
				&c.ID,
				&c.FirstName,
				&c.MiddleName,
				&c.Surname,
				&c.CheckNumber,
				&c.AccountNumber,
				&c.PhoneNumber,
				&c.BranchID,
				&c.BranchName,
				&c.Status,
				&c.CreatedAt,
			); err != nil {
				http.Error(w, "failed to scan row", http.StatusInternalServerError)
				return
			}
			customers = append(customers, c)
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(customers)
		return
	}

	// Paginated + searchable query
	whereParts := []string{"c.deleted_at IS NULL"}
	args := []any{}

	if search != "" {
		pattern := "%" + search + "%"
		whereParts = append(whereParts, "(c.first_name LIKE ? OR c.middle_name LIKE ? OR c.surname LIKE ? OR c.account_number LIKE ? OR c.phone_number LIKE ?)")
		args = append(args, pattern, pattern, pattern, pattern, pattern)
	}

	whereClause := strings.Join(whereParts, " AND ")
	countQuery := "SELECT COUNT(*) FROM customers c JOIN branches b ON c.branch_id = b.id WHERE " + whereClause

	var total int
	if err := h.DB.QueryRow(countQuery, args...).Scan(&total); err != nil {
		http.Error(w, "failed to count customers", http.StatusInternalServerError)
		return
	}

	listQuery := `
		SELECT c.id, c.first_name, c.middle_name, c.surname,
		       c.check_number, c.account_number, c.phone_number,
		       c.branch_id, b.branch_name, c.status, c.created_at
		FROM customers c
		JOIN branches b ON c.branch_id = b.id
		WHERE ` + whereClause + `
		ORDER BY c.created_at DESC
		LIMIT ? OFFSET ?;
	`
	argsWithPage := append(args, pageSize, (page-1)*pageSize)
	rows, err := h.DB.Query(listQuery, argsWithPage...)
	if err != nil {
		http.Error(w, "failed to query customers", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var customers []models.Customer
	for rows.Next() {
		var c models.Customer
		if err := rows.Scan(
			&c.ID,
			&c.FirstName,
			&c.MiddleName,
			&c.Surname,
			&c.CheckNumber,
			&c.AccountNumber,
			&c.PhoneNumber,
			&c.BranchID,
			&c.BranchName,
			&c.Status,
			&c.CreatedAt,
		); err != nil {
			http.Error(w, "failed to scan row", http.StatusInternalServerError)
			return
		}
		customers = append(customers, c)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"data":      customers,
		"page":      page,
		"page_size": pageSize,
		"total":     total,
		"total_pages": func() int {
			if pageSize == 0 {
				return 0
			}
			return (total + pageSize - 1) / pageSize
		}(),
	})
}

// ListBranches returns all active branches for use in dropdowns.
func (h *CustomersHandler) ListBranches(w http.ResponseWriter, r *http.Request) {
	const q = `
		SELECT id, branch_name, branch_code, location, contact_phone
		FROM branches;
	`

	rows, err := h.DB.Query(q)
	if err != nil {
		http.Error(w, "failed to query branches", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var branches []Branch
	for rows.Next() {
		var b Branch
		if err := rows.Scan(&b.ID, &b.BranchName, &b.BranchCode, &b.Location, &b.ContactPhone); err != nil {
			http.Error(w, "failed to scan branch", http.StatusInternalServerError)
			return
		}
		branches = append(branches, b)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(branches)
}

// CreateBranch inserts a new branch into the branches table.
func (h *CustomersHandler) CreateBranch(w http.ResponseWriter, r *http.Request) {
	var req CreateBranchRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.BranchName == "" || req.BranchCode == "" {
		http.Error(w, "branch_name and branch_code are required", http.StatusBadRequest)
		return
	}

	const q = `
		INSERT INTO branches (branch_name, branch_code, location, contact_phone, created_at)
		VALUES (?, ?, ?, ?, NOW());
	`

	res, err := h.DB.Exec(q, req.BranchName, req.BranchCode, req.Location, req.ContactPhone)
	if err != nil {
		http.Error(w, "failed to create branch", http.StatusInternalServerError)
		return
	}

	id, err := res.LastInsertId()
	if err != nil {
		http.Error(w, "failed to read inserted id", http.StatusInternalServerError)
		return
	}

	if h.AuditLogger != nil {
		_ = h.AuditLogger.LogActionJSON(0, "CREATE_BRANCH", "branches", int(id), nil, req, GetIPAddress(r))
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"id":            id,
		"branch_name":   req.BranchName,
		"branch_code":   req.BranchCode,
		"location":      req.Location,
		"contact_phone": req.ContactPhone,
	})
}

// CreateCustomerRequest represents the payload to create a new customer.
type CreateCustomerRequest struct {
	FirstName     string `json:"first_name"`
	MiddleName    string `json:"middle_name"`
	Surname       string `json:"surname"`
	CheckNumber   string `json:"check_number"`
	AccountNumber string `json:"account_number"`
	PhoneNumber   string `json:"phone_number"`
	BranchID      int    `json:"branch_id"`
}

// CreateCustomer inserts a new customer into the database.
func (h *CustomersHandler) CreateCustomer(w http.ResponseWriter, r *http.Request) {
	var req CreateCustomerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}

	if req.FirstName == "" || req.Surname == "" || req.CheckNumber == "" || req.AccountNumber == "" || req.BranchID == 0 {
		http.Error(w, "missing required fields", http.StatusBadRequest)
		return
	}

	const q = `
		INSERT INTO customers (
			first_name, middle_name, surname,
			check_number, account_number, phone_number,
			branch_id, status, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', NOW());
	`

	res, err := h.DB.Exec(q,
		req.FirstName,
		req.MiddleName,
		req.Surname,
		req.CheckNumber,
		req.AccountNumber,
		req.PhoneNumber,
		req.BranchID,
	)
	if err != nil {
		log.Printf("CreateCustomer: failed to create customer: %v", err)

		// Return clear validation-style errors for duplicate keys
		if mysqlErr, ok := err.(*mysql.MySQLError); ok && mysqlErr.Number == 1062 {
			msg := "duplicate value"
			if strings.Contains(mysqlErr.Message, "account_number") {
				msg = "account number already exists"
			} else if strings.Contains(mysqlErr.Message, "check_number") {
				msg = "check number already exists"
			}
			http.Error(w, msg, http.StatusBadRequest)
			return
		}

		http.Error(w, "failed to create customer", http.StatusInternalServerError)
		return
	}

	id, err := res.LastInsertId()
	if err != nil {
		log.Printf("CreateCustomer: failed to read inserted id: %v", err)
		http.Error(w, "failed to read inserted id", http.StatusInternalServerError)
		return
	}

	if h.AuditLogger != nil {
		_ = h.AuditLogger.LogActionJSON(0, "CREATE_CUSTOMER", "customers", int(id), nil, req, GetIPAddress(r))
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"id":             id,
		"first_name":     req.FirstName,
		"middle_name":    req.MiddleName,
		"surname":        req.Surname,
		"check_number":   req.CheckNumber,
		"account_number": req.AccountNumber,
		"phone_number":   req.PhoneNumber,
		"branch_id":      req.BranchID,
		"status":         "Active",
	})
}
