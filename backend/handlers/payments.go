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
	
}
