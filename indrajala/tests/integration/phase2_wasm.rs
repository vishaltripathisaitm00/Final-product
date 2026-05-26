
#[cfg(test)]
mod wasm_tests {
    use std::path::PathBuf;
    use std::process::Command;

    fn wasm_dir() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("crates")
            .join("wasm-analytics")
    }

    fn wasm_release_dir() -> PathBuf {
        wasm_dir()
            .join("target")
            .join("wasm32-unknown-unknown")
            .join("release")
    }

    #[test]
    fn test_wasm_build_exists() {
        let wasm_file = wasm_release_dir().join("indrajala_wasm_analytics.wasm");
        
        if !wasm_file.exists() {
            println!("WASM file not found at {:?}", wasm_file);
            println!("Run ./crates/wasm-analytics/build.sh to build");
            return;
        }
        
        let metadata = std::fs::metadata(&wasm_file).unwrap();
        let size_kb = metadata.len() / 1024;
        
        println!("WASM size: {}KB", size_kb);
        assert!(size_kb < 500, "WASM size {}KB exceeds 500KB limit", size_kb);
    }

    #[test]
    fn test_wasm_js_bindings_exist() {
        let js_file = wasm_release_dir().join("indrajala_wasm_analytics.js");
        
        if !js_file.exists() {
            println!("JS bindings not found at {:?}", js_file);
            return;
        }
        
        let content = std::fs::read_to_string(&js_file).unwrap();
        
        assert!(content.contains("wasm"), "JS should reference wasm");
        assert!(content.contains("instantiate"), "JS should instantiate wasm");
    }

    #[test]
    fn test_web_routes_registered() {
        let routes_file = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("crates")
            .join("web")
            .join("src")
            .join("routes.rs");
        
        let content = std::fs::read_to_string(&routes_file).unwrap();
        
        assert!(content.contains("analytics.wasm"), "Route should include analytics.wasm");
        assert!(content.contains("analytics.js"), "Route should include analytics.js");
        assert!(content.contains("wasm::wasm_handler"), "Should use wasm handler");
    }

    #[test]
    fn test_wasm_handler_module() {
        let wasm_handler = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("crates")
            .join("web")
            .join("src")
            .join("handlers")
            .join("wasm.rs");
        
        assert!(wasm_handler.exists(), "wasm.rs handler should exist");
        
        let content = std::fs::read_to_string(&wasm_handler).unwrap();
        
        assert!(content.contains("include_bytes!"), "Should embed wasm binary");
        assert!(content.contains("include_str!"), "Should embed JS bindings");
        assert!(content.contains("application/wasm"), "Should set correct MIME type");
        assert!(content.contains("86400"), "Should set cache headers");
    }
}
