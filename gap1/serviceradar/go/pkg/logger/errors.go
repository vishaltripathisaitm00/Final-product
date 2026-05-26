/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package logger

import "errors"

var (
	// Certificate parsing errors.
	errFailedToParseCACert = errors.New("failed to parse CA certificate")
)