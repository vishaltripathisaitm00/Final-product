
//
//
//
// Unless required by applicable law or agreed to in writing, software
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

import {
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class AdminaApi implements ICredentialType {
	name = 'adminaApi';
	displayName = 'Admina API';
	documentationUrl = 'https://admina.org/docs/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'Proxy URL',
			name: 'proxyUrl',
			type: 'string',
			default: 'http://localhost:8080',
			placeholder: 'http://localhost:8080',
			description: 'Base URL of the Admina governance proxy',
			required: true,
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description: 'Optional API key for authenticated access',
		},
	];
}
