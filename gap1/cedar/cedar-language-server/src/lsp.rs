/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

pub(crate) fn new_symbol(
    name: String,
    range: tower_lsp_server::ls_types::Range,
    kind: tower_lsp_server::ls_types::SymbolKind,
) -> tower_lsp_server::ls_types::DocumentSymbol {
    tower_lsp_server::ls_types::DocumentSymbol {
        name,
        detail: None,
        kind,
        tags: None,
        range,
        selection_range: range,
        children: None,
        #[expect(deprecated, reason = "deprecated")]
        deprecated: None,
    }
}
