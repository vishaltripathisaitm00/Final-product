use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_float, c_void};
use veclite_db::VecLite;

/// # Safety
/// Caller must pass a valid null-terminated string.
#[no_mangle]
pub unsafe extern "C" fn veclite_open(path: *const c_char) -> *mut c_void {
    if path.is_null() {
        return std::ptr::null_mut();
    }
    let c_str = CStr::from_ptr(path);
    let str_path = match c_str.to_str() {
        Ok(s) => s,
        Err(_) => return std::ptr::null_mut(),
    };
    match VecLite::open(str_path) {
        Ok(db) => Box::into_raw(Box::new(db)) as *mut c_void,
        Err(_) => std::ptr::null_mut(),
    }
}

/// # Safety
/// Caller must pass a valid pointer returned by `veclite_open`.
#[no_mangle]
pub unsafe extern "C" fn veclite_close(db: *mut c_void) {
    if !db.is_null() {
        let _ = Box::from_raw(db as *mut VecLite);
    }
}

/// # Safety
/// Valid strings and float array of `dim` size.
#[no_mangle]
pub unsafe extern "C" fn veclite_insert(
    db: *mut c_void,
    id: *const c_char,
    vector: *const c_float,
    dim: usize,
) -> i32 {
    if db.is_null() || id.is_null() || vector.is_null() {
        return -1;
    }
    let db = &mut *(db as *mut VecLite);
    let c_id = CStr::from_ptr(id).to_str().unwrap_or("");
    let vec_slice = std::slice::from_raw_parts(vector, dim);
    match db.insert(c_id, vec_slice.to_vec(), None) {
        Ok(_) => 0,
        Err(_) => -1,
    }
}

/// # Safety
/// Returns a malloc'd string (JSON). Caller must free it with `veclite_free_string`.
#[no_mangle]
pub unsafe extern "C" fn veclite_search(
    db: *mut c_void,
    query: *const c_float,
    dim: usize,
    k: usize,
) -> *mut c_char {
    if db.is_null() || query.is_null() {
        return std::ptr::null_mut();
    }
    let db = &*(db as *mut VecLite);
    let vec_slice = std::slice::from_raw_parts(query, dim);
    let res = db.search(vec_slice, k).unwrap_or_default();

    // Quick JSON serialization for FFI
    let json = serde_json::to_string(&res).unwrap_or_else(|_| "[]".to_string());
    CString::new(json).unwrap().into_raw()
}

/// # Safety
/// Free string returned by `veclite_search`
#[no_mangle]
pub unsafe extern "C" fn veclite_free_string(s: *mut c_char) {
    if !s.is_null() {
        let _ = CString::from_raw(s);
    }
}
