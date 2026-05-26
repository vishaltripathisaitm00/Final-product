import veclite


def main():
    db_path = "example_python.vec"

    # Open the database
    db = veclite.VecLite(db_path)

    # Insert a vector
    vec = [0.1, 0.5, 0.8]
    db.insert("doc_1", vec)
    print("Successfully inserted vector for doc_1.")

    # Search the vector
    results = db.search(vec, 5)

    print("Search results:")
    for result in results:
        # Result format: (id, score)
        doc_id, score = result
        print(f" - Match: {doc_id} (Score: {score:.4f})")


if __name__ == "__main__":
    main()
