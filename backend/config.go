package main

import "os"

type Config struct {
	DBUser       string
	DBPassword   string
	DBHost       string
	DBPort       string
	DBName       string
	JWTSecret    string
	PartnerID    string
	HashingSalt  string
	SimbankingEP string
	AuthToken    string
}

func LoadConfig() Config {
   return Config{
	   DBUser:       getEnv("DB_USER", "maswi"),
	   DBPassword:   getEnv("DB_PASSWORD", "Maswi6464"),
	   DBHost:       getEnv("DB_HOST", "127.0.0.1"),
	   DBPort:       getEnv("DB_PORT", "3306"),
	   DBName:       getEnv("DB_NAME", "masco_crdb"),
	   JWTSecret:    getEnv("JWT_SECRET", "Xq+araJ9VwOzqtYF6nmaRh6MnKn4Sw8caxkUDDbnfSA="),
	   PartnerID:    getEnv("CRDB_PARTNER_ID", "fcc19daa-68c9-482e-86cd-a5f1d64cb8d2"),
	   HashingSalt:  getEnv("CRDB_HASHING_SALT", "kdaz9/m4nSLNUGoFLc5SPSKG/n63wMBTo9Ws3kvbXELm/D0gbAhJpeyQfvhp+Kv7i78TFg6BvOV+64LYax2JSCJcO5ySF1bLSraJUvYbgmUIMKIzP4TBIJQxzPULIHAylLbLMA=="),
	   SimbankingEP: getEnv("SIMBANKING_EP", "https://pre-bbank.co.tz/common/direct-debit/1.0.0/mandate"),
	   AuthToken:    getEnv("CRDB_AUTH_TOKEN", ""),
   }
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
