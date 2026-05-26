/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

package mapper

import "strings"

func selectNamedBaseURLConfigs[T any](
	job *DiscoveryJob,
	all []T,
	namesOption string,
	urlsOption string,
	nameFn func(T) string,
	baseURLFn func(T) string,
) ([]T, string) {
	if len(all) == 0 || job == nil || job.Params == nil {
		return all, ""
	}

	opts := job.Params.Options
	if len(opts) == 0 {
		return all, ""
	}

	allowedNames := parseCSVSet(opts[namesOption], true)
	allowedURLs := parseCSVSet(opts[urlsOption], false)
	if len(allowedNames) == 0 && len(allowedURLs) == 0 {
		return all, ""
	}

	filtered := filterNamedBaseURLConfigs(all, allowedNames, allowedURLs, nameFn, baseURLFn)
	return filtered, opts[namesOption] + "|" + opts[urlsOption]
}

func filterNamedBaseURLConfigs[T any](
	all []T,
	allowedNames map[string]bool,
	allowedURLs map[string]bool,
	nameFn func(T) string,
	baseURLFn func(T) string,
) []T {
	filtered := make([]T, 0, len(all))

	for _, item := range all {
		nameKey := strings.ToLower(strings.TrimSpace(nameFn(item)))
		urlKey := normalizeURLKey(baseURLFn(item))

		if allowedNames[nameKey] || allowedURLs[urlKey] {
			filtered = append(filtered, item)
		}
	}

	return filtered
}
