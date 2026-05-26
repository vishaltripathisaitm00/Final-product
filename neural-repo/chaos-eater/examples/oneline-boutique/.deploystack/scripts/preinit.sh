#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

ROOT=$(pwd)
sed -i.tmp  "s/project_id/gcp_project_id/" $ROOT/terraform/terraform.tfvars
