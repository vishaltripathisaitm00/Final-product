/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

use super::token::WrappedToken;

/// Configuraton struct that specifies line width and indentation width
#[derive(Debug, Clone)]
pub struct Config {
    pub line_width: usize,
    pub indent_width: isize,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            line_width: 80,
            indent_width: 2,
        }
    }
}

#[derive(Debug)]
pub struct Context<'a, 'src> {
    pub config: &'a Config,
    pub tokens: Vec<WrappedToken<'src>>,
}
