package veclite

/*
#cgo LDFLAGS: -L../../target/release -lveclite_ffi
#include "../c/veclite.h"
#include <stdlib.h>
*/
import "C"
import "unsafe"

// VecLite represents a connection to a VecLite database.
type VecLite struct {
	db unsafe.Pointer
}

// Open creates a new VecLite instance by opening the DB at the specified path.
func Open(path string) *VecLite {
	cPath := C.CString(path)
	defer C.free(unsafe.Pointer(cPath))
	db := C.veclite_open(cPath)
	return &VecLite{db: db}
}

// Close closes the database connection.
func (v *VecLite) Close() {
	if v.db != nil {
		C.veclite_close(v.db)
		v.db = nil
	}
}

// Insert adds a vector with a given ID to the database.
func (v *VecLite) Insert(id string, vector []float32) bool {
	cID := C.CString(id)
	defer C.free(unsafe.Pointer(cID))
	
	dim := len(vector)
	var cVector *C.float
	if dim > 0 {
		cVector = (*C.float)(unsafe.Pointer(&vector[0]))
	}
	
	res := C.veclite_insert(v.db, cID, cVector, C.size_t(dim))
	return res == 0
}

// Search queries the database for the k most similar vectors.
func (v *VecLite) Search(query []float32, k int) string {
	dim := len(query)
	var cQuery *C.float
	if dim > 0 {
		cQuery = (*C.float)(unsafe.Pointer(&query[0]))
	}
	
	cRes := C.veclite_search(v.db, cQuery, C.size_t(dim), C.size_t(k))
	if cRes == nil {
		return "[]"
	}
	defer C.veclite_free_string(cRes)
	
	return C.GoString(cRes)
}
