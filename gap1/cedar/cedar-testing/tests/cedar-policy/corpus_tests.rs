/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

//! Integration tests auto-generated using the differential tester.

use cedar_testing::integration_testing::perform_integration_test_from_json;
use cedar_testing::test_files::get_corpus_tests;
use rstest::rstest;

// for now we have a single #[test] that runs all the corpus tests.
// The disadvantage of this is that only one error message will be displayed,
// even if many of the corpus tests fail.
#[rstest]
// Don't run the corpus tests by default because they can take a minute to
// complete, slowing things down substantially.
#[ignore]
#[expect(clippy::panic, reason = "Corpus Tests")]
fn corpus_tests(
    // TODO(#438): rstest can use a glob to have one test for each matching
    // file, but we're dynamically resolving the corpus test folder, so this
    // doesn't work.
    #[values(
        "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "a", "b", "c", "d", "e", "f"
    )]
    prefix: &str,
) {
    for test_json in get_corpus_tests(prefix) {
        perform_integration_test_from_json(test_json);
    }
}
