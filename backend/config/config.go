package config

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
		HashingSalt:  getEnv("CRDB_HASHING_SALT", "N/tqpPE3BGF5MaohZxHQlz6t8vu2xQFWjtrU+A/bV3MCi8QBAU+UsUZJ2X6ZRr+WKWeVQAnJuHGEOBP0e+hzhUct60yqyhQrvuTo/G3j5X/TuuMyJJtIW2WHXBE9Pkr3TXipsQ=="),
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
