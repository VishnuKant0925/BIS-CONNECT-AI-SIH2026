import unittest
import httpx
from main import app, fuse, Prediction
import numpy as np


class TestModel(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)

    async def test_supported(self):
        for text, expected in [("where can I get it tested", "lab"),
                               ("सोने की शुद्धता", "hallmark"),
                               ("weather forecast today", "unknown"),
                               ("unrelated zzzxyz", "unknown")]:
            response = await self.client.post("/v1/intent", json={"text": text})
            self.assertEqual(Prediction(**response.json()).intent, expected)

    async def test_invalid(self):
        for text in ["", "b" * 401]:
            self.assertEqual((await self.client.post("/v1/intent", json={"text": text})).status_code, 422)

    def test_fusion(self):
        self.assertEqual(fuse([np.array([0, 2]), np.array([1, 2])])[0], 2)
