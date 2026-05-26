#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

from setuptools import setup, find_packages

tests_require = ["pytest", "mypy"]

setup(
    name="transformer",
    version="0.2.0",
    author_email="dsun20@bloomberg.net",
    license="../../LICENSE.txt",
    url="https://github.com/kserve/kserve/tree/master/docs/samples/kafka",
    description="Transformer",
    long_description=open("README.md").read(),
    python_requires=">=3.7",
    packages=find_packages("transformer"),
    install_requires=[
        "kserve>0.10.0",
        "pandas>=0.24.2",
        "opencv-python-headless==4.7.0.72",
    ],
    tests_require=tests_require,
    extras_require={"test": tests_require},
)
