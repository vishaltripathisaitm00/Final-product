#!/bin/bash

#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.


while IFS= read -r -d '' file
do
  if ! grep -q Copyright "$file"
    then
      cat hack/boilerplate.go.txt "$file" > "$file".new && mv "$file".new "$file"
    fi
done <   <(find ./pkg ./cmd -name '*.go' -print0)

while IFS= read -r -d '' file
do
  if ! grep -q Copyright "$file"
    then
      cat hack/boilerplate.python.txt "$file" > "$file".new && mv "$file".new "$file"
    fi
done <   <(find ./python -name '*.py' -print0)
