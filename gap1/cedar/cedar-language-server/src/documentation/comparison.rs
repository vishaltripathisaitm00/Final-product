/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

use crate::impl_documentation_from_markdown_file;

impl_documentation_from_markdown_file!(EqualsDocumentation, "markdown/comparison/equals.md");
impl_documentation_from_markdown_file!(NotEqualsDocumentation, "markdown/comparison/not_equals.md");
impl_documentation_from_markdown_file!(LessThanDocumentation, "markdown/comparison/less_than.md");
impl_documentation_from_markdown_file!(
    LessThanOrEqualsDocumentation,
    "markdown/comparison/less_than_or_equals.md"
);
impl_documentation_from_markdown_file!(
    GreaterThanDocumentation,
    "markdown/comparison/greater_than.md"
);
impl_documentation_from_markdown_file!(
    GreaterThanOrEqualsDocumentation,
    "markdown/comparison/greater_than_or_equals.md"
);
impl_documentation_from_markdown_file!(LikeDocumentation, "markdown/comparison/like.md");
