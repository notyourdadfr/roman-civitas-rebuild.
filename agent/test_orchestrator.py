import unittest
from orchestrator import plan, load

class PlannerTests(unittest.TestCase):
    def setUp(self):
        self.config = load("config.json")
        self.queue = load("task_queue.json")
    def test_disabled(self):
        self.assertFalse(plan(self.config,self.queue)["enabled"])
    def test_next_task(self):
        self.assertEqual(plan(self.config,self.queue)["task"]["id"],"QA-001")
    def test_wrong_repo(self):
        self.config["repository"]="other/repo"
        with self.assertRaises(ValueError): plan(self.config,self.queue)
    def test_protected_file(self):
        self.config["allowed_game_files"].append("index.html")
        with self.assertRaises(ValueError): plan(self.config,self.queue)
    def test_no_pending(self):
        self.assertIsNone(plan(self.config,[])["task"])
    def test_no_api(self):
        self.assertEqual(plan(self.config,self.queue)["api_calls"],0)

if __name__ == "__main__":
    unittest.main()
