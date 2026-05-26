/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package config

import (
	"context"
)

// Validator interface for configurations that need validation.
type Validator interface {
	Validate() error
}

// Loader interface for loading configurations from various sources.
type ConfigLoader interface {
	Load(ctx context.Context, path string, dst interface{}) error
}
