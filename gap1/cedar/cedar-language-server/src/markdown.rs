/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

use std::fmt::Write as _;

pub(crate) struct MarkdownBuilder {
    content: String,
}

impl MarkdownBuilder {
    pub(crate) fn new() -> Self {
        Self {
            content: String::new(),
        }
    }

    pub(crate) fn header(&mut self, text: &str) -> &mut Self {
        let _ = write!(self.content, "**{text}**\n\n");
        self
    }

    pub(crate) fn paragraph(&mut self, text: &str) -> &mut Self {
        self.content.push_str(text);
        self.content.push_str("\n\n");
        self
    }

    pub(crate) fn code_block(&mut self, language: &str, code: &str) -> &mut Self {
        let _ = write!(self.content, "```{language}\n{code}\n```\n\n");
        self
    }

    pub(crate) fn push_with_new_line(&mut self, text: &str) -> &mut Self {
        self.content.push('\n');
        self.content.push_str(text);
        self.content.push('\n');
        self
    }

    pub(crate) fn push_str(&mut self, text: &str) -> &mut Self {
        self.content.push_str(text);
        self
    }

    pub(crate) fn build(&mut self) -> String {
        std::mem::take(&mut self.content)
    }
}
