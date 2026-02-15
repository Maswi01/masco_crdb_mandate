package handlers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestConvertDDMMYYYYToISO(t *testing.T) {
	assert.Equal(t, "2024-12-31", convertDDMMYYYYToISO("31/12/2024"))
	assert.Equal(t, "2024-12-31", convertDDMMYYYYToISO("31-12-2024"))
	assert.Equal(t, "2024-12-31", convertDDMMYYYYToISO("2024-12-31"))
}

func TestCrdbUnifiedCallback_InvalidJSON(t *testing.T) {
	h := &MandatesHandler{}

	req := httptest.NewRequest(http.MethodPost, "/api/crdb/callback", bytes.NewReader([]byte("not-json")))
	w := httptest.NewRecorder()

	h.CrdbUnifiedCallback(w, req)

	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestCrdbUnifiedCallback_InvalidMandateData(t *testing.T) {
	h := &MandatesHandler{}

	payload := map[string]any{
		"callbackType": "REQUEST_STATUS",
		"requestId":    "REQ-123",
		"status":       "APPROVED",
		"data":         "not-an-object",
	}
	body, _ := json.Marshal(payload)

	req := httptest.NewRequest(http.MethodPost, "/api/crdb/callback", bytes.NewReader(body))
	w := httptest.NewRecorder()

	h.CrdbUnifiedCallback(w, req)

	assert.Equal(t, http.StatusBadRequest, w.Code)
}
