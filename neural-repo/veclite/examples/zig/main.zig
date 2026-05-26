const std = @import("std");
const veclite = @import("../../bindings/zig/veclite.zig");

pub fn main() !void {
    const db_path = "example_zig.vec";

    // Open the database
    var db = veclite.VecLite.open(db_path);
    defer db.close();

    // Insert a vector
    const vec = [_]f32{ 0.1, 0.5, 0.8 };
    const success = db.insert("doc_1", &vec);
    if (!success) {
        std::debug.print("Failed to insert vector.\n", .{});
        return;
    }
    std::debug.print("Successfully inserted vector for doc_1.\n", .{});

    // Search the vector
    const results = db.search(&vec, 5);

    std::debug.print("Search results:\n", .{});
    std::debug.print(" - {s}\n", .{results});
}
