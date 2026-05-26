/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package remoteaccess

import (
	"bytes"
	"strings"
)

func sanitizeKernelCString(data []byte) string {
	if len(data) == 0 {
		return ""
	}
	if index := bytes.IndexByte(data, 0); index >= 0 {
		data = data[:index]
	}
	return sanitizeKernelString(string(data))
}

func sanitizeKernelString(value string) string {
	if value == "" {
		return ""
	}

	value = strings.ToValidUTF8(value, "?")

	return strings.Map(func(r rune) rune {
		if r < ' ' || r == 0x7f {
			return -1
		}
		return r
	}, value)
}
