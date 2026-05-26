/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

// Package db pkg/db/interfaces.go
package db


//go:generate mockgen -source=interfaces.go -destination=mock_db.go -package=db

// Service represents the CNPG-backed database operations used by consumers.
type Service interface {
	Close() error
}
