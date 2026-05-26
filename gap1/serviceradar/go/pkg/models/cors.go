/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package models

// CORSConfig contains Cross-Origin Resource Sharing configuration.
// @Description Configuration for Cross-Origin Resource Sharing (CORS) for the API.
type CORSConfig struct {
	// List of origins allowed to access the API
	AllowedOrigins []string `json:"allowed_origins" example:"['*','https://example.com']"`
	// Whether to allow credentials (cookies, authorization headers) in CORS requests
	AllowCredentials bool `json:"allow_credentials" example:"true"`
}
