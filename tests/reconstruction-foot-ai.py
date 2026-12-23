"""Run with .local/organ-ai/venv/bin/python after pnpm run imaging:feet."""
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import fennecseg
import nibabel as nib
import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'server' / 'imaging'))
from foot_inference import _cpu_conv, predict_foot


class FootModel(unittest.TestCase):
    def test_cpu_convolution_halo(self):
        torch.manual_seed(42)
        with torch.inference_mode():
            for stride in (1, 2):
                layer = torch.nn.Conv3d(3, 5, 3, stride=stride, padding=1)
                for depth in (7, 8, 9, 10):
                    source = torch.randn(1, 3, depth, 7, 6)
                    for rows in (1, 2, 3):
                        actual = _cpu_conv(layer, source, rows * 3 * 7 * 6 * 27 * 4)
                        torch.testing.assert_close(actual, layer(source))

    def test_grid_and_labels(self):
        # Synthetic marker volume to test axis permutations and flips independently
        # of detection quality. Load the real safetensors and stub only prediction.
        xyz = np.zeros((7, 13, 8), dtype=np.float32)
        xyz[1:7, 4, 6] = np.arange(23, 29)
        xyz[0, 1, 0] = 21
        affine = np.array([[0, -.6, 0, 14], [-.7, 0, 0, 70], [0, 0, -.8, 16], [0, 0, 0, 1.]])

        def markers(model, image):
            self.assertEqual(nib.aff2axcodes(image.affine), ('R', 'A', 'S'))
            self.assertTrue(image.dataobj.flags.c_contiguous)
            self.assertEqual(model.labels[23], 'tarsal_left')
            self.assertEqual(model.labels[28], 'toes_right')
            return nib.Nifti1Image(image.dataobj.astype('uint8'), image.affine)

        env = {'TOTALSEG_WEIGHTS_PATH': str(ROOT / '.local/organ-ai/weights'), 'CV_ORGAN_DEVICE': 'cpu'}
        with patch.dict(os.environ, env), patch.object(fennecseg, 'predict', markers):
            for labels in ([23, 24], [25, 26], [27, 28], list(range(23, 29))):
                mask, details = predict_foot(xyz, affine, labels)
                np.testing.assert_array_equal(mask, np.isin(xyz, labels).transpose(2, 1, 0))
                self.assertEqual(details['labelIds'], labels)
            with self.assertRaisesRegex(ValueError, '未检出'):
                predict_foot(np.zeros_like(xyz), affine, [23, 24])
            with self.assertRaisesRegex(ValueError, '无效'):
                predict_foot(xyz, affine, [21, 22])


if __name__ == '__main__':
    unittest.main()
