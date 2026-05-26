/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package db

import "errors"

var (
	// Core database errors.
	ErrFailedOpenDB = errors.New("failed to open database")

	// CNPG configuration helpers.
	ErrCNPGConfigMissing   = errors.New("cnpg: missing configuration")
	ErrCNPGLackingTLSFiles = errors.New("cnpg tls requires cert_file, key_file, and ca_file")
	ErrCNPGTLSDisabled     = errors.New("cnpg tls configuration requires sslmode not be disable")
)
