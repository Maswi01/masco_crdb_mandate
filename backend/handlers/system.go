package handlers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os/exec"
	"runtime"
	"time"
)

type SystemHandler struct {
	StartTime time.Time
	Version   string
}

type SystemStatusResponse struct {
	Status     string  `json:"status"`
	Version    string  `json:"version"`
	UptimeSec  float64 `json:"uptime_sec"`
	ServerTime string  `json:"server_time"`
	GoVersion  string  `json:"go_version"`
	OS         string  `json:"os"`
	Arch       string  `json:"arch"`
}

type CommandStatusResponse struct {
	OK     bool   `json:"ok"`
	Output string `json:"output"`
	Error  string `json:"error,omitempty"`
}

// Status returns basic information about the running backend instance.
func (h *SystemHandler) Status(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	uptime := now.Sub(h.StartTime).Seconds()

	resp := SystemStatusResponse{
		Status:     "ok",
		Version:    h.Version,
		UptimeSec:  uptime,
		ServerTime: now.Format(time.RFC3339),
		GoVersion:  runtime.Version(),
		OS:         runtime.GOOS,
		Arch:       runtime.GOARCH,
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// ServiceStatus returns the output of the backend service status command.
// By default, it calls `systemctl status chogo-backend.service` on systems
// where systemd is available. On other systems, it will return an error
// indicating that the command failed.
func (h *SystemHandler) ServiceStatus(w http.ResponseWriter, r *http.Request) {
	out, err := runCommand("systemctl", "status", "chogo-backend.service")
	resp := CommandStatusResponse{Output: out}
	if err != nil {
		resp.OK = false
		resp.Error = err.Error()
	} else {
		resp.OK = true
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// IPsecStatus returns the raw output of `ipsec status` so the UI can show
// tunnel state. If the command is not available or fails, an error is
// returned alongside any partial output.
func (h *SystemHandler) IPsecStatus(w http.ResponseWriter, r *http.Request) {
	out, err := runCommand("ipsec", "status")
	resp := CommandStatusResponse{Output: out}
	if err != nil {
		resp.OK = false
		resp.Error = err.Error()
	} else {
		resp.OK = true
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// RestartBackend attempts to restart the backend service using systemctl.
// This is intended to be called only from a trusted admin UI.
func (h *SystemHandler) RestartBackend(w http.ResponseWriter, r *http.Request) {
	out, err := runCommand("systemctl", "restart", "chogo-backend.service")
	resp := CommandStatusResponse{Output: out}
	if err != nil {
		resp.OK = false
		resp.Error = err.Error()
	} else {
		resp.OK = true
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// RestartIPsec restarts the IPsec service (ipsec restart) so that
// configuration or secret changes can take effect.
func (h *SystemHandler) RestartIPsec(w http.ResponseWriter, r *http.Request) {
	out, err := runCommand("ipsec", "restart")
	resp := CommandStatusResponse{Output: out}
	if err != nil {
		resp.OK = false
		resp.Error = err.Error()
	} else {
		resp.OK = true
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// DeployBackend executes a deployment helper script responsible for
// building and deploying the backend service.
func (h *SystemHandler) DeployBackend(w http.ResponseWriter, r *http.Request) {
	out, err := runCommand("/usr/local/bin/deploy-backend")
	resp := CommandStatusResponse{Output: out}
	if err != nil {
		resp.OK = false
		resp.Error = err.Error()
	} else {
		resp.OK = true
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// DeployFrontend executes a deployment helper script responsible for
// building and deploying the frontend artifacts.
func (h *SystemHandler) DeployFrontend(w http.ResponseWriter, r *http.Request) {
	out, err := runCommand("/usr/local/bin/deploy-frontend")
	resp := CommandStatusResponse{Output: out}
	if err != nil {
		resp.OK = false
		resp.Error = err.Error()
	} else {
		resp.OK = true
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// runCommand is a small helper that executes a command and returns its
// combined standard output and standard error as a string.
func runCommand(name string, args ...string) (string, error) {
	cmd := exec.Command(name, args...)
	var buf bytes.Buffer
	cmd.Stdout = &buf
	cmd.Stderr = &buf
	if err := cmd.Run(); err != nil {
		return buf.String(), err
	}
	return buf.String(), nil
}
