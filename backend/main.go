package main

import (
	"log"
	"net/http"
	"time"

	"masco_crdb_backend/config"
	"masco_crdb_backend/handlers"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
		}
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}
func main() {
	cfg := config.LoadConfig()

	db, err := OpenDB(cfg)
	if err != nil {

		log.Fatalf("failed to open DB: %v", err)
	}
	defer db.Close()

	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(corsMiddleware)

	authHandler := &handlers.AuthHandler{DB: db, JWTSecret: []byte(cfg.JWTSecret)}
	customersHandler := &handlers.CustomersHandler{DB: db}
	paymentsHandler := &handlers.PaymentsHandler{DB: db}
	mandatesHandler := &handlers.MandatesHandler{
		DB:              db,
		TokenManager:    handlers.NewTokenManager(),
		PaymentsHandler: paymentsHandler,
	}
	reportHandler := &handlers.ReportHandler{DB: db}
	usersHandler := &handlers.UsersHandler{DB: db}
	settingsHandler := &handlers.SettingsHandler{DB: db}
	systemHandler := &handlers.SystemHandler{StartTime: time.Now(), Version: "dev"}

	r.Post("/api/auth/login", authHandler.Login)
	r.Post("/api/auth/change-password", authHandler.ChangePassword)
	r.Get("/api/customers", customersHandler.ListCustomers)
	r.Get("/api/branches", customersHandler.ListBranches)
	r.Post("/api/customers", customersHandler.CreateCustomer)
	r.Post("/api/branches", customersHandler.CreateBranch)
	r.Get("/api/mandates", reportHandler.ListMandatesReport)
	r.Post("/api/mandates", mandatesHandler.CreateMandate)
	r.Post("/api/mandates/liquidate", mandatesHandler.LiquidateMandate)
	r.Post("/api/crdb/callback", mandatesHandler.CrdbUnifiedCallback)
	r.Get("/api/system/crdb-calls", mandatesHandler.RecentCrdbCalls)
	r.Get("/api/crdb/callback-logs", mandatesHandler.GetCallbackLogs)
	r.Get("/api/payments", reportHandler.ListPaymentsReport)

	// Users management endpoints
	r.Get("/api/users", usersHandler.ListUsers)
	r.Post("/api/users", usersHandler.CreateUser)
	r.Patch("/api/users/{id}/status", usersHandler.UpdateUserStatus)
	r.Post("/api/users/{id}/reset-password", usersHandler.ResetUserPassword)
	r.Patch("/api/users/{id}/permissions", usersHandler.UpdateUserPermissions)

	// Settings for CRDB integration (PartnerId, HASHING_SALT, SIMBANKING_EP, etc.)
	r.Get("/api/settings", settingsHandler.ListSettings)
	r.Post("/api/settings", settingsHandler.UpdateSettings)

	// System / backend status endpoints
	r.Get("/api/system/status", systemHandler.Status)
	r.Get("/api/system/service-status", systemHandler.ServiceStatus)
	r.Get("/api/system/ipsec-status", systemHandler.IPsecStatus)
	r.Get("/api/system/ipsec-tunnels", systemHandler.IPsecTunnels)
	r.Get("/api/system/ipsec-tunnel-logs", systemHandler.IPsecTunnelLogs)
	r.Post("/api/system/ipsec-tunnel/update", systemHandler.UpdateIPsecTunnel)
	r.Post("/api/system/backend-restart", systemHandler.RestartBackend)
	r.Post("/api/system/ipsec-restart", systemHandler.RestartIPsec)
	r.Post("/api/system/deploy-backend", systemHandler.DeployBackend)
	r.Post("/api/system/deploy-frontend", systemHandler.DeployFrontend)
	r.Post("/api/system/terminal", systemHandler.Terminal)

	log.Println("Backend listening on :8080")
	if err := http.ListenAndServe(":8080", r); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
