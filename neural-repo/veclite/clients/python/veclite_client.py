import requests

class VecLiteClient:
    def __init__(self, url="http://localhost:8080"):
        self.url = url
        
    def insert(self, id, vector, metadata=None):
        requests.post(f"{self.url}/insert", json={
            "id": id,
            "vector": vector,
            "metadata": metadata
        })
        
    def search(self, query, k=5):
        res = requests.post(f"{self.url}/search", json={
            "query": query,
            "k": k
        })
        return res.json()
