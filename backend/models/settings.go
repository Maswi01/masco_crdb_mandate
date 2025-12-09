package models

// Setting represents a simple key/value configuration stored in the database.
type Setting struct {
	Key   string `json:"key"`
	Value string `json:"value"`
}
