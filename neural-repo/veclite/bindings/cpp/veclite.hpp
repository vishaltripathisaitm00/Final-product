#pragma once
#include "../c/veclite.h"
#include <string>
#include <vector>

class VecLite {
    void* db;
public:
    VecLite(const std::string& path) {
        db = veclite_open(path.c_str());
    }
    ~VecLite() {
        if (db) veclite_close(db);
    }
    bool insert(const std::string& id, const std::vector<float>& vec) {
        return veclite_insert(db, id.c_str(), vec.data(), vec.size()) == 0;
    }
    std::string search(const std::vector<float>& query, size_t k) {
        char* res = veclite_search(db, query.data(), query.size(), k);
        if (!res) return "[]";
        std::string s(res);
        veclite_free_string(res);
        return s;
    }
};
