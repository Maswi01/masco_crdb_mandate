package handlers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os/exec"
	"runtime"
	"strings"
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

// IPsecTunnel represents a single logical tunnel with both static
// configuration (gateways, subnets, IKE version) and dynamic runtime
// status parsed from `ipsec status`.
type IPsecTunnel struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Service       string   `json:"service"`
	LocalGateway  string   `json:"local_gateway"`
	RemoteGateway string   `json:"remote_gateway"`
	LocalSubnets  []string `json:"local_subnets"`
	RemoteSubnets []string `json:"remote_subnets"`
	IkeVersion    string   `json:"ike_version"`
	Phase1Status  string   `json:"phase1_status"`
	Phase2Status  string   `json:"phase2_status"`
	Encryption    string   `json:"encryption"`
	BytesIn       string   `json:"bytes_in"`
	BytesOut      string   `json:"bytes_out"`
	LastEstablish string   `json:"last_established"`
	Uptime        string   `json:"uptime"`
	Health        string   `json:"health"`
}

// IPsecTunnelGroup groups tunnels by business service (e.g. Masco UAT).
type IPsecTunnelGroup struct {
	ID      string        `json:"id"`
	Name    string        `json:"name"`
	Tunnels []IPsecTunnel `json:"tunnels"`
}

// ipsecTunnelConfig is a static description of the tunnels we expect.
// Dynamic status fields are filled in from `ipsec status` output.
var ipsecTunnelConfig = []IPsecTunnelGroup{
	{
		ID:   "masco-uat",
		Name: "Masco Finance UAT",
		Tunnels: []IPsecTunnel{
			{
				ID:            "crdb-masco-uat",
				Name:          "CRDB-Masco-UAT",
				Service:       "Masco Finance UAT",
				LocalGateway:  "102.xxx.xxx.xxx",
				RemoteGateway: "196.xxx.xxx.xxx",
				LocalSubnets:  []string{"10.10.10.0/24"},
				RemoteSubnets: []string{"172.16.10.0/24"},
				IkeVersion:    "IKEv2",
				Encryption:    "AES256-SHA256-DH14 / AES256-SHA256-PFS14",
			},
		},
	},
	{
		ID:      "masco-live",
		Name:    "Masco Finance LIVE",
		Tunnels: []IPsecTunnel{},
	},
	{
		ID:      "chogo-uat",
		Name:    "Chogo Credit UAT",
		Tunnels: []IPsecTunnel{},
	},
	{
		ID:   "chogo-live",
		Name: "Chogo Credit LIVE",
		Tunnels: []IPsecTunnel{
			{
				ID:            "crdb-chogo-live",
				Name:          "CRDB-Chogo-Live",
				Service:       "Chogo Credit LIVE",
				LocalGateway:  "102.xxx.xxx.xxx",
				RemoteGateway: "196.xxx.xxx.xxx",
				LocalSubnets:  []string{"10.20.20.0/24"},
				RemoteSubnets: []string{"172.16.20.0/24"},
				IkeVersion:    "IKEv2",
				Encryption:    "AES256-SHA256-DH14 / AES256-SHA256-PFS14",
			},
		},
	},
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

// IPsecTunnels returns a structured view of configured IPsec tunnels,
// enriching static configuration with basic up/down health based on
// the current `ipsec status` output. This powers the IPSec Tunnels
// page in the admin UI.
func (h *SystemHandler) IPsecTunnels(w http.ResponseWriter, r *http.Request) {
	out, err := runCommand("ipsec", "status")
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(struct {
			Error string `json:"error"`
		}{Error: err.Error()})
		return
	}

	groups := make([]IPsecTunnelGroup, len(ipsecTunnelConfig))
	for gi, g := range ipsecTunnelConfig {
		groups[gi].ID = g.ID
		groups[gi].Name = g.Name
		groups[gi].Tunnels = make([]IPsecTunnel, len(g.Tunnels))
		for ti, t := range g.Tunnels {
			// copy static fields
			groups[gi].Tunnels[ti] = t

			// naive health detection: if the tunnel name appears in the
			// `ipsec status` output, consider Phase1/Phase2 UP, otherwise
			// mark them DOWN. This can be refined later with more detailed
			// parsing tailored to the strongSwan output format.
			if strings.Contains(out, t.Name) {
				groups[gi].Tunnels[ti].Phase1Status = "UP"
				groups[gi].Tunnels[ti].Phase2Status = "UP"
				groups[gi].Tunnels[ti].Health = "green"
			} else {
				groups[gi].Tunnels[ti].Phase1Status = "DOWN"
				groups[gi].Tunnels[ti].Phase2Status = "DOWN"
				groups[gi].Tunnels[ti].Health = "red"
			}
		}
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(groups)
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
