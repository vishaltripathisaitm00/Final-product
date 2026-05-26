#include <iostream>
#include <vector>
#include <string>
#include "../../bindings/cpp/veclite.hpp"

int main() {
    const std::string db_path = "example_cpp.vec";

    // Open the database
    VecLite db(db_path);

    // Insert a vector
    std::vector<float> vec = {0.1f, 0.5f, 0.8f};
    bool success = db.insert("doc_1", vec);
    if (!success) {
        std::cerr << "Failed to insert vector." << std::endl;
        return 1;
    }
    std::cout << "Successfully inserted vector for doc_1." << std::endl;

    // Search the vector
    std::string results = db.search(vec, 5);

    std::cout << "Search results:" << std::endl;
    std::cout << " - " << results << std::endl;

    return 0;
}
