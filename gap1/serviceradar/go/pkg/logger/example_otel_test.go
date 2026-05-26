/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package logger_test

import (
	"context"
	"os"
	"time"

	"github.com/carverauto/serviceradar/go/pkg/logger"
)

func Example_otelConfiguration() {
	config := &logger.Config{
		Level:      "debug",
		Debug:      true,
		Output:     "stdout",
		TimeFormat: "",
		OTel: logger.OTelConfig{
			Enabled:      true,
			Endpoint:     "localhost:4317",
			ServiceName:  "my-service",
			BatchTimeout: logger.Duration(5 * time.Second),
			Insecure:     true,
			Headers: map[string]string{
				"Authorization": "Bearer token123",
			},
		},
	}

	if config.OTel.Enabled {
		logger.Info().Msg("OTel logging is enabled")
	}
}

func Example_otelEnvironmentVariables() {
	_ = os.Setenv("OTEL_LOGS_ENABLED", "true")
	_ = os.Setenv("OTEL_EXPORTER_OTLP_LOGS_ENDPOINT", "localhost:4317")
	_ = os.Setenv("OTEL_SERVICE_NAME", "serviceradar")
	_ = os.Setenv("OTEL_EXPORTER_OTLP_LOGS_HEADERS", "Authorization=Bearer token123,X-API-Key=abc123")
	_ = os.Setenv("OTEL_EXPORTER_OTLP_LOGS_INSECURE", "true")

	config := logger.DefaultConfig()

	err := logger.Init(context.Background(), config)
	if err != nil {
		panic(err)
	}

	defer func() {
		if err := logger.Shutdown(); err != nil {
			panic(err)
		}
	}()

	logger.Info().
		Str("user_id", "12345").
		Str("operation", "login").
		Msg("User authenticated successfully")

	logger.Error().
		Str("error", "connection timeout").
		Int("retry_count", 3).
		Msg("Failed to connect to database")
}

func Example_otelWithoutCollector() {
	config := &logger.Config{
		Level:  "info",
		Output: "stdout",
		OTel: logger.OTelConfig{
			Enabled: false,
		},
	}

	err := logger.Init(context.Background(), config)
	if err != nil {
		panic(err)
	}

	logger.Info().Msg("This will only go to stdout, not to OTel collector")
}

func Example_otelGracefulShutdown() {
	defer func() {
		if err := logger.Shutdown(); err != nil {
			logger.Error().Err(err).Msg("Failed to shutdown logger")
		}
	}()

	config := &logger.Config{
		Level:  "info",
		Output: "stdout",
		OTel: logger.OTelConfig{
			Enabled:     true,
			Endpoint:    "localhost:4317",
			ServiceName: "my-service",
			Insecure:    true,
		},
	}

	err := logger.Init(context.Background(), config)
	if err != nil {
		panic(err)
	}

	logger.Info().Msg("Application shutting down")
}
