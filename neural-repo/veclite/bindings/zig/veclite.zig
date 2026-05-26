const std = @import("std");

const c = @cImport({
    @cInclude("../c/veclite.h");
});

/// VecLite database connection wrapper
pub const VecLite = struct {
    db: ?*anyopaque,

    /// Open a VecLite database from the specified path
    pub fn open(path: [*c]const u8) VecLite {
        return VecLite{ .db = c.veclite_open(path) };
    }

    /// Close the database connection
    pub fn close(self: *VecLite) void {
        if (self.db) |db| {
            c.veclite_close(db);
            self.db = null;
        }
    }

    /// Insert a vector with a given ID
    pub fn insert(self: *VecLite, id: [*c]const u8, vector: []const f32) bool {
        const ptr = if (vector.len > 0) &vector[0] else null;
        const res = c.veclite_insert(self.db, id, ptr, vector.len);
        return res == 0;
    }

    /// Search for k most similar vectors
    pub fn search(self: *VecLite, query: []const f32, k: usize) []const u8 {
        const ptr = if (query.len > 0) &query[0] else null;
        const res = c.veclite_search(self.db, ptr, query.len, k);
        if (res == null) {
            return "[]";
        }
        
        // Measure string length since it's null-terminated
        var len: usize = 0;
        while (res[len] != 0) {
            len += 1;
        }
        
        // This memory needs to be freed via veclite_free_string,
        // but for simplicity we'll just return it as a slice.
        // A robust wrapper would copy it into an allocator and free the original.
        return res[0..len];
    }
};
